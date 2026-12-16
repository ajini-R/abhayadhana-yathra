import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../db/pool.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { amountSchema, filterDate, pastDateSchema, PAYMENT_METHODS, todayInSriLanka } from '../../lib/money.js';
import { pageMeta, pageQuery } from '../../lib/pagination.js';
import { requireFinanceAdmin } from '../../middleware/auth.js';
import { logAction } from '../audit/audit.service.js';
import { notifyAdmins } from '../realtime/notify.js';
import { photoPath, photoUpload, removePhoto, savePhoto } from '../volunteer/volunteerPhoto.js';

/**
 * Step 10: when the TREASURER records, changes, deletes or restores money, the admin is told.
 * (The admin's own changes need no message.)
 */
export async function treasurerDid(
  req: import('express').Request,
  kind: 'expense' | 'donation' | 'income',
  action: 'recorded' | 'updated' | 'deleted' | 'restored',
  amount: string,
) {
  if (req.financeRole !== 'treasurer') return;
  const tab = kind === 'expense' ? 'expenses' : kind === 'donation' ? 'donations' : 'income';
  await notifyAdmins({ type: 'finance.treasurer_record', data: { who: req.user!.name, kind, action, amount }, link: `/admin/finance/${tab}` });
}

/**
 * Step 9: the finance records (admin + Treasurer).
 *
 * Every route here runs AFTER requireFinance (see app.ts), so req.user and req.financeRole are set.
 * Parts only the admin may change also use requireFinanceAdmin.
 *
 * Money out = expenses. Money in = donations (Step 8) + other income + the opening balance.
 * Nothing here is ever really deleted: "delete" hides a record (soft delete) and it can be restored.
 */

const idParam = z.coerce.number().int().positive();
const RECEIPT_SIZE = 1600; // receipts need to stay readable, so they are kept bigger than face photos

// =====================================================================
// Who am I?   GET /api/finance/me
// =====================================================================
export const financeMeRouter = Router();
financeMeRouter.get('/', (req, res) => {
  res.json({ data: { id: req.user!.id, name: req.user!.name, role: req.financeRole } });
});

// =====================================================================
// Lists for the forms
// =====================================================================
export const financeOptionsRouter = Router();

// Donor NAMES only (the Treasurer picks "who gave it"). Phone, email, town and notes stay with the admin.
financeOptionsRouter.get('/donors', async (_req, res) => {
  const { rows } = await pool.query('SELECT id, name, public_name AS "publicName" FROM donors ORDER BY name LIMIT 2000');
  res.json({ data: rows });
});

// =====================================================================
// Categories   /api/finance/categories
// =====================================================================
export const categoriesRouter = Router();

const CATEGORY_COLUMNS = `c.id, c.name, c.is_active AS "isActive", c.sort_order AS "sortOrder",
  (SELECT count(*)::int FROM expenses e WHERE e.category_id = c.id AND e.deleted_at IS NULL) AS "expenseCount"`;

categoriesRouter.get('/', async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${CATEGORY_COLUMNS} FROM expense_categories c ORDER BY c.is_active DESC, c.sort_order, c.name`);
  res.json({ data: rows });
});

const categoryBody = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters').max(60),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

function duplicateName(err: unknown): never {
  if ((err as { code?: string }).code === '23505') throw conflict('A category with this name already exists.');
  throw err;
}

categoriesRouter.post('/', requireFinanceAdmin, async (req, res) => {
  const b = categoryBody.parse(req.body);
  const { rows } = await pool
    .query<{ id: number }>(
      `INSERT INTO expense_categories (name, sort_order) VALUES ($1, COALESCE($2, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM expense_categories))) RETURNING id`,
      [b.name, b.sortOrder ?? null],
    )
    .catch(duplicateName);
  await logAction(req.user!.id, 'category.created', 'expense_category', rows[0]!.id, { name: b.name });
  const { rows: out } = await pool.query(`SELECT ${CATEGORY_COLUMNS} FROM expense_categories c WHERE c.id = $1`, [rows[0]!.id]);
  res.status(201).json({ data: out[0] });
});

// Rename, hide/show or reorder. There is no delete: hiding keeps old expenses in their category.
categoriesRouter.patch('/:id', requireFinanceAdmin, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = categoryBody.partial().parse(req.body);
  const { rowCount } = await pool
    .query(
      `UPDATE expense_categories SET name = COALESCE($2, name), is_active = COALESCE($3, is_active), sort_order = COALESCE($4, sort_order) WHERE id = $1`,
      [id, b.name ?? null, b.isActive ?? null, b.sortOrder ?? null],
    )
    .catch(duplicateName);
  if (!rowCount) throw notFound('Category');
  await logAction(req.user!.id, 'category.updated', 'expense_category', id, b);
  const { rows } = await pool.query(`SELECT ${CATEGORY_COLUMNS} FROM expense_categories c WHERE c.id = $1`, [id]);
  res.json({ data: rows[0] });
});

// =====================================================================
// Shared helpers for the two kinds of records (expenses, other income)
// =====================================================================
async function checkProject(projectId: number | null | undefined) {
  if (!projectId) return;
  const { rowCount } = await pool.query('SELECT 1 FROM projects WHERE id = $1', [projectId]);
  if (!rowCount) throw badRequest('That project no longer exists.', { projectId: 'Choose a project from the list' });
}

/** Build "?from ?to ?project ?deleted" filters. Column names are fixed text, never from the visitor. */
function recordFilters(q: Record<string, unknown>, dateCol: string, alias: string) {
  const params: unknown[] = [];
  const where: string[] = [q.deleted === 'yes' ? `${alias}.deleted_at IS NOT NULL` : `${alias}.deleted_at IS NULL`];
  const add = (sql: (p: string) => string, v: unknown) => { params.push(v); where.push(sql(`$${params.length}`)); };
  if (q.project === 'general') where.push(`${alias}.project_id IS NULL`);
  else { const p = idParam.safeParse(q.project); if (p.success) add((x) => `${alias}.project_id = ${x}`, p.data); }
  const from = filterDate.safeParse(q.from);
  if (from.success) add((x) => `${alias}.${dateCol} >= ${x}::date`, from.data);
  const to = filterDate.safeParse(q.to);
  if (to.success) add((x) => `${alias}.${dateCol} <= ${x}::date`, to.data);
  return { params, where, add };
}

// =====================================================================
// Expenses (money out)   /api/finance/expenses
// =====================================================================
export const expensesRouter = Router();

const EXPENSE_COLUMNS = `e.id, e.amount::text AS amount, e.spent_on AS "spentOn", e.description, e.paid_to AS "paidTo", e.method,
  e.category_id AS "categoryId", c.name AS "categoryName",
  e.project_id AS "projectId", p.title->>'en' AS "projectTitle",
  (e.receipt_key IS NOT NULL) AS "hasReceipt",
  u.name AS "recordedBy", e.created_at AS "createdAt", e.deleted_at AS "deletedAt"`;
const EXPENSE_FROM = `FROM expenses e
  JOIN expense_categories c ON c.id = e.category_id
  LEFT JOIN projects p ON p.id = e.project_id
  LEFT JOIN users u ON u.id = e.recorded_by`;

const expenseFields = {
  amount: amountSchema,
  spentOn: pastDateSchema,
  categoryId: z.coerce.number().int().positive({ message: 'Choose a category' }),
  projectId: z.coerce.number().int().positive().nullable().optional(),
  description: z.string().trim().min(2, 'Write what it was for').max(300),
  paidTo: z.string().trim().max(120).optional(),
  method: z.enum(PAYMENT_METHODS).default('cash'),
};
const createExpense = z.object(expenseFields);
const updateExpense = z.object(expenseFields).partial().extend({ method: z.enum(PAYMENT_METHODS).optional() });

async function checkCategory(categoryId: number | undefined, mustBeActive: boolean) {
  if (!categoryId) return;
  const { rows } = await pool.query<{ is_active: boolean }>('SELECT is_active FROM expense_categories WHERE id = $1', [categoryId]);
  if (!rows[0]) throw badRequest('That category does not exist.', { categoryId: 'Choose a category' });
  if (mustBeActive && !rows[0].is_active) throw badRequest('That category is hidden. Choose another one.', { categoryId: 'Choose a category' });
}

async function loadExpense(id: number, includeDeleted = false) {
  const { rows } = await pool.query(`SELECT ${EXPENSE_COLUMNS} ${EXPENSE_FROM} WHERE e.id = $1 ${includeDeleted ? '' : 'AND e.deleted_at IS NULL'}`, [id]);
  if (!rows[0]) throw notFound('Expense');
  return rows[0] as { id: number; amount: string; deletedAt: string | null } & Record<string, unknown>;
}

// ?category= ?project=<id>|general ?from= ?to= ?deleted=yes ?receipt=missing
expensesRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const { params, where, add } = recordFilters(req.query, 'spent_on', 'e');
  const cat = idParam.safeParse(req.query.category);
  if (cat.success) add((x) => `e.category_id = ${x}`, cat.data);
  if (req.query.receipt === 'missing') where.push('e.receipt_key IS NULL');
  const w = `WHERE ${where.join(' AND ')}`;
  const { rows } = await pool.query(
    `SELECT ${EXPENSE_COLUMNS} ${EXPENSE_FROM} ${w} ORDER BY e.spent_on DESC, e.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: s } = await pool.query<{ n: number; total: string }>(
    `SELECT count(*)::int AS n, COALESCE(SUM(e.amount), 0)::text AS total FROM expenses e ${w}`,
    params,
  );
  res.json({ data: rows, meta: { ...pageMeta(page, limit, s[0]?.n ?? 0), totalAmount: s[0]?.total ?? '0.00' } });
});

expensesRouter.post('/', async (req, res) => {
  const b = createExpense.parse(req.body);
  await checkCategory(b.categoryId, true);
  await checkProject(b.projectId);
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO expenses (amount, spent_on, category_id, project_id, description, paid_to, method, recorded_by)
     VALUES ($1::numeric, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [b.amount, b.spentOn, b.categoryId, b.projectId ?? null, b.description, b.paidTo ?? '', b.method, req.user!.id],
  );
  const id = rows[0]!.id;
  await logAction(req.user!.id, 'expense.recorded', 'expense', id, { amount: b.amount, by: req.financeRole });
  await treasurerDid(req, 'expense', 'recorded', b.amount);
  res.status(201).json({ data: await loadExpense(id) });
});

expensesRouter.patch('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = updateExpense.parse(req.body);
  const old = await loadExpense(id);
  // Moving an OLD expense into a hidden category is not allowed, but keeping it there is fine.
  if (b.categoryId !== undefined && b.categoryId !== old.categoryId) await checkCategory(b.categoryId, true);
  await checkProject(b.projectId);
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (col: string, v: unknown, cast = '') => { params.push(v); sets.push(`${col} = $${params.length}${cast}`); };
  if (b.amount !== undefined) set('amount', b.amount, '::numeric');
  if (b.spentOn !== undefined) set('spent_on', b.spentOn);
  if (b.categoryId !== undefined) set('category_id', b.categoryId);
  if (b.projectId !== undefined) set('project_id', b.projectId);
  if (b.description !== undefined) set('description', b.description);
  if (b.paidTo !== undefined) set('paid_to', b.paidTo);
  if (b.method !== undefined) set('method', b.method);
  if (sets.length) {
    params.push(id);
    await pool.query(`UPDATE expenses SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  }
  await logAction(req.user!.id, 'expense.updated', 'expense', id, { changed: Object.keys(b), oldAmount: old.amount, newAmount: b.amount ?? old.amount });
  await treasurerDid(req, 'expense', 'updated', b.amount ?? old.amount);
  res.json({ data: await loadExpense(id) });
});

expensesRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const old = await loadExpense(id);
  await pool.query('UPDATE expenses SET deleted_at = now(), deleted_by = $2 WHERE id = $1', [id, req.user!.id]);
  await logAction(req.user!.id, 'expense.deleted', 'expense', id, { amount: old.amount });
  await treasurerDid(req, 'expense', 'deleted', old.amount);
  res.json({ data: { ok: true } });
});

expensesRouter.post('/:id/restore', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const old = await loadExpense(id, true);
  if (!old.deletedAt) throw badRequest('This expense is not deleted.');
  await pool.query('UPDATE expenses SET deleted_at = NULL, deleted_by = NULL WHERE id = $1', [id]);
  await logAction(req.user!.id, 'expense.restored', 'expense', id, { amount: old.amount });
  await treasurerDid(req, 'expense', 'restored', old.amount);
  res.json({ data: await loadExpense(id) });
});

// ---------- Receipt photo (private file, never public) ----------
async function receiptKey(id: number) {
  const { rows } = await pool.query<{ receipt_key: string | null }>('SELECT receipt_key FROM expenses WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!rows[0]) throw notFound('Expense');
  return rows[0].receipt_key;
}

expensesRouter.get('/:id/receipt', async (req, res) => {
  const key = await receiptKey(idParam.parse(req.params.id));
  if (!key) throw notFound('Receipt');
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex');
  res.type('image/webp');
  res.sendFile(photoPath(key));
});

expensesRouter.post('/:id/receipt', photoUpload.single('receipt'), async (req, res) => {
  const id = idParam.parse(req.params.id);
  if (!req.file) throw badRequest('Choose a photo of the receipt.', { receipt: 'Choose a photo of the receipt' });
  const oldKey = await receiptKey(id);
  const key = await savePhoto(req.file.buffer, RECEIPT_SIZE);
  await pool.query('UPDATE expenses SET receipt_key = $1 WHERE id = $2', [key, id]);
  await removePhoto(oldKey);
  await logAction(req.user!.id, 'expense.receipt_added', 'expense', id);
  res.json({ data: await loadExpense(id) });
});

expensesRouter.delete('/:id/receipt', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const oldKey = await receiptKey(id);
  await pool.query('UPDATE expenses SET receipt_key = NULL WHERE id = $1', [id]);
  await removePhoto(oldKey);
  await logAction(req.user!.id, 'expense.receipt_removed', 'expense', id);
  res.json({ data: await loadExpense(id) });
});

// =====================================================================
// Other income + opening balance (money in, not a donation)   /api/finance/income
// =====================================================================
export const incomeRouter = Router();

const INCOME_COLUMNS = `o.id, o.kind, o.amount::text AS amount, o.received_on AS "receivedOn", o.source, o.method, o.note,
  o.project_id AS "projectId", p.title->>'en' AS "projectTitle",
  u.name AS "recordedBy", o.created_at AS "createdAt", o.deleted_at AS "deletedAt"`;
const INCOME_FROM = `FROM other_income o LEFT JOIN projects p ON p.id = o.project_id LEFT JOIN users u ON u.id = o.recorded_by`;

const incomeFields = {
  kind: z.enum(['opening_balance', 'other']).default('other'),
  amount: amountSchema,
  receivedOn: pastDateSchema,
  source: z.string().trim().min(2, 'Write where the money came from').max(200),
  projectId: z.coerce.number().int().positive().nullable().optional(),
  method: z.enum(PAYMENT_METHODS).default('cash'),
  note: z.string().trim().max(500).optional(),
};
const createIncome = z.object(incomeFields);
const updateIncome = z.object(incomeFields).partial().extend({
  kind: z.enum(['opening_balance', 'other']).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
});

async function loadIncome(id: number, includeDeleted = false) {
  const { rows } = await pool.query(`SELECT ${INCOME_COLUMNS} ${INCOME_FROM} WHERE o.id = $1 ${includeDeleted ? '' : 'AND o.deleted_at IS NULL'}`, [id]);
  if (!rows[0]) throw notFound('Income');
  return rows[0] as { id: number; kind: 'opening_balance' | 'other'; amount: string; deletedAt: string | null } & Record<string, unknown>;
}

/** The opening balance is admin-only (it changes every balance), and there is only one. */
function guardOpening(req: import('express').Request, kind: string | undefined) {
  if (kind === 'opening_balance' && req.financeRole !== 'admin') throw badRequest('Only the admin can set the opening balance.');
}
function oneOpening(err: unknown): never {
  if ((err as { code?: string }).code === '23505') throw conflict('There is already an opening balance. Edit that one instead.');
  if ((err as { constraint?: string }).constraint === 'opening_balance_is_general') {
    throw badRequest('The opening balance belongs to the general fund, not to a project.', { projectId: 'Choose the general fund' });
  }
  throw err;
}

incomeRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const { params, where } = recordFilters(req.query, 'received_on', 'o');
  const w = `WHERE ${where.join(' AND ')}`;
  const { rows } = await pool.query(
    `SELECT ${INCOME_COLUMNS} ${INCOME_FROM} ${w} ORDER BY (o.kind = 'opening_balance') DESC, o.received_on DESC, o.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: s } = await pool.query<{ n: number; total: string }>(
    `SELECT count(*)::int AS n, COALESCE(SUM(o.amount), 0)::text AS total FROM other_income o ${w}`,
    params,
  );
  const { rows: ob } = await pool.query(`SELECT ${INCOME_COLUMNS} ${INCOME_FROM} WHERE o.kind = 'opening_balance' AND o.deleted_at IS NULL`);
  res.json({ data: rows, meta: { ...pageMeta(page, limit, s[0]?.n ?? 0), totalAmount: s[0]?.total ?? '0.00', openingBalance: ob[0] ?? null } });
});

incomeRouter.post('/', async (req, res) => {
  const b = createIncome.parse(req.body);
  guardOpening(req, b.kind);
  await checkProject(b.projectId);
  const { rows } = await pool
    .query<{ id: number }>(
      `INSERT INTO other_income (kind, amount, received_on, source, project_id, method, note, recorded_by)
       VALUES ($1, $2::numeric, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [b.kind, b.amount, b.receivedOn, b.source, b.projectId ?? null, b.method, b.note ?? '', req.user!.id],
    )
    .catch(oneOpening);
  const id = rows[0]!.id;
  await logAction(req.user!.id, 'income.recorded', 'income', id, { amount: b.amount, kind: b.kind, by: req.financeRole });
  await treasurerDid(req, 'income', 'recorded', b.amount);
  res.status(201).json({ data: await loadIncome(id) });
});

incomeRouter.patch('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = updateIncome.parse(req.body);
  const old = await loadIncome(id);
  guardOpening(req, old.kind);
  guardOpening(req, b.kind);
  await checkProject(b.projectId);
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (col: string, v: unknown, cast = '') => { params.push(v); sets.push(`${col} = $${params.length}${cast}`); };
  if (b.kind !== undefined) set('kind', b.kind);
  if (b.amount !== undefined) set('amount', b.amount, '::numeric');
  if (b.receivedOn !== undefined) set('received_on', b.receivedOn);
  if (b.source !== undefined) set('source', b.source);
  if (b.projectId !== undefined) set('project_id', b.projectId);
  if (b.method !== undefined) set('method', b.method);
  if (b.note !== undefined) set('note', b.note);
  if (sets.length) {
    params.push(id);
    await pool.query(`UPDATE other_income SET ${sets.join(', ')} WHERE id = $${params.length}`, params).catch(oneOpening);
  }
  await logAction(req.user!.id, 'income.updated', 'income', id, { changed: Object.keys(b), oldAmount: old.amount, newAmount: b.amount ?? old.amount });
  await treasurerDid(req, 'income', 'updated', b.amount ?? old.amount);
  res.json({ data: await loadIncome(id) });
});

incomeRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const old = await loadIncome(id);
  guardOpening(req, old.kind);
  await pool.query('UPDATE other_income SET deleted_at = now(), deleted_by = $2 WHERE id = $1', [id, req.user!.id]);
  await logAction(req.user!.id, 'income.deleted', 'income', id, { amount: old.amount });
  await treasurerDid(req, 'income', 'deleted', old.amount);
  res.json({ data: { ok: true } });
});

incomeRouter.post('/:id/restore', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const old = await loadIncome(id, true);
  guardOpening(req, old.kind);
  if (!old.deletedAt) throw badRequest('This record is not deleted.');
  await pool.query('UPDATE other_income SET deleted_at = NULL, deleted_by = NULL WHERE id = $1', [id]).catch(oneOpening);
  await logAction(req.user!.id, 'income.restored', 'income', id, { amount: old.amount });
  await treasurerDid(req, 'income', 'restored', old.amount);
  res.json({ data: await loadIncome(id) });
});

// =====================================================================
// Projects: goal, budget, budget vs actual   /api/finance/projects
// =====================================================================
export const financeProjectsRouter = Router();

/** "ok" under 90 %, "near" from 90 % (a warning before it is too late), "over" above 100 %. */
export function budgetStatus(planned: number | null, actual: number): 'ok' | 'near' | 'over' | 'unplanned' {
  if (planned === null) return actual > 0 ? 'unplanned' : 'ok';
  if (actual > planned) return 'over';
  if (actual >= planned * 0.9) return 'near';
  return 'ok';
}

const PROJECT_COLUMNS = `p.id, p.title->>'en' AS title, p.status, p.progress_status AS "progressStatus", p.end_date AS "endDate",
  s.goal::text AS goal, s.raised::text AS raised, s.spent::text AS spent, (s.raised - s.spent)::text AS balance,
  s.budget_total::text AS "budgetTotal",
  CASE WHEN s.goal IS NULL THEN NULL ELSE round(s.raised * 100 / s.goal)::int END AS "percentRaised"`;

financeProjectsRouter.get('/', async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT ${PROJECT_COLUMNS} FROM projects p JOIN project_finance_summary s ON s.project_id = p.id
      WHERE p.status <> 'archived' OR s.raised > 0 OR s.spent > 0
      ORDER BY (p.progress_status = 'ongoing') DESC, p.title->>'en'`,
  );
  res.json({ data: rows });
});

/** Budget lines: every category that is planned OR has spending in this project. */
async function budgetLines(projectId: number) {
  const { rows } = await pool.query<{ category_id: number; name: string; planned: string | null; actual: string }>(
    `SELECT c.id AS category_id, c.name, b.planned_amount::text AS planned,
            COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.project_id = $1 AND e.category_id = c.id AND e.deleted_at IS NULL), 0)::text AS actual
       FROM expense_categories c
       LEFT JOIN project_budget_items b ON b.category_id = c.id AND b.project_id = $1
      WHERE b.project_id IS NOT NULL
         OR EXISTS (SELECT 1 FROM expenses e WHERE e.project_id = $1 AND e.category_id = c.id AND e.deleted_at IS NULL)
      ORDER BY c.sort_order, c.name`,
    [projectId],
  );
  return rows.map((r) => {
    const planned = r.planned === null ? null : Number(r.planned);
    const actual = Number(r.actual);
    return {
      categoryId: r.category_id, categoryName: r.name, planned: r.planned, actual: r.actual,
      percentUsed: planned ? Math.round((actual * 100) / planned) : null,
      status: budgetStatus(planned, actual),
    };
  });
}

/**
 * "How much is still needed each week to reach the goal by the end date?"
 * Example: goal 100,000, raised 40,000, 6 weeks left → 60,000 / 6 = 10,000 per week.
 */
export function weeklyNeed(goal: string | null, raised: string, endDate: string | null, today: string) {
  if (!goal || !endDate) return null;
  const missing = Number(goal) - Number(raised);
  if (missing <= 0) return { missing: '0.00', weeksLeft: 0, perWeek: '0.00', reached: true };
  const days = Math.round((Date.parse(endDate) - Date.parse(today)) / 86_400_000) + 1; // the end day counts
  if (days <= 0) return { missing: missing.toFixed(2), weeksLeft: 0, perWeek: null, reached: false, ended: true };
  const weeksLeft = Math.ceil(days / 7);
  return { missing: missing.toFixed(2), weeksLeft, perWeek: (Math.ceil((missing * 100) / weeksLeft) / 100).toFixed(2), reached: false };
}

financeProjectsRouter.get('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query(`SELECT ${PROJECT_COLUMNS} FROM projects p JOIN project_finance_summary s ON s.project_id = p.id WHERE p.id = $1`, [id]);
  const p = rows[0] as { goal: string | null; raised: string; endDate: string | null } | undefined;
  if (!p) throw notFound('Project');
  res.json({ data: { ...p, budget: await budgetLines(id), need: weeklyNeed(p.goal, p.raised, p.endDate, todayInSriLanka()) } });
});

const budgetBody = z.object({
  goal: z.union([amountSchema, z.null()]),
  items: z
    .array(z.object({ categoryId: z.coerce.number().int().positive(), amount: amountSchema }))
    .max(50)
    .refine((xs) => new Set(xs.map((x) => x.categoryId)).size === xs.length, 'Each category can appear only once'),
});

// Replace the goal and the whole budget in ONE transaction: all saved, or nothing.
financeProjectsRouter.put('/:id/budget', requireFinanceAdmin, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = budgetBody.parse(req.body);
  await withTransaction(async (db) => {
    const { rowCount } = await db.query('UPDATE projects SET fundraising_goal = $2::numeric WHERE id = $1', [id, b.goal]);
    if (!rowCount) throw notFound('Project');
    await db.query('DELETE FROM project_budget_items WHERE project_id = $1', [id]);
    for (const item of b.items) {
      await db.query('INSERT INTO project_budget_items (project_id, category_id, planned_amount) VALUES ($1, $2, $3::numeric)', [id, item.categoryId, item.amount])
        .catch((err: { code?: string }) => {
          if (err.code === '23503') throw badRequest('One of the categories does not exist.');
          throw err;
        });
    }
    await logAction(req.user!.id, 'project.budget_set', 'project', id, { goal: b.goal, items: b.items.length }, db);
  });
  res.json({ data: { ok: true } });
});
