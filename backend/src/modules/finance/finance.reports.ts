import { createRequire } from 'node:module';
import path from 'node:path';
import { Router, type Response } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { badRequest } from '../../lib/errors.js';
import { filterDate, todayInSriLanka } from '../../lib/money.js';
import { budgetStatus } from './finance.routes.js';

/**
 * Step 9: everything that is CALCULATED from the records — the overview, forecasts and reports.
 * Nothing here writes to the database. All adding up is done by PostgreSQL (exact NUMERIC maths);
 * amounts leave the server as text like "1234.50".
 */
export const financeReportsRouter = Router();

const idParam = z.coerce.number().int().positive();

/** The chosen period. Default: from 1 January of this year until today (Sri Lanka time). */
function period(q: Record<string, unknown>) {
  const today = todayInSriLanka();
  const from = filterDate.safeParse(q.from).success ? String(q.from) : `${today.slice(0, 4)}-01-01`;
  const to = filterDate.safeParse(q.to).success ? String(q.to) : today;
  if (from > to) throw badRequest('The start date must be before the end date.');
  // Limit the size of a report (and of the monthly chart) to 10 years.
  if (Number(to.slice(0, 4)) - Number(from.slice(0, 4)) > 10) throw badRequest('Choose a period of 10 years or less.');
  return { from, to, today };
}

// =====================================================================
// Overview   GET /api/finance/summary?from=&to=
// =====================================================================
financeReportsRouter.get('/summary', async (req, res) => {
  const { from, to, today } = period(req.query);

  // 1. Money in and out DURING the period.
  //    The opening balance is not "income" (it is money you already had), so it is kept separate.
  const { rows: t } = await pool.query<Record<string, string>>(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM donations    WHERE deleted_at IS NULL AND donated_on  BETWEEN $1 AND $2)::text AS donations,
       (SELECT COALESCE(SUM(amount), 0) FROM other_income WHERE deleted_at IS NULL AND kind = 'other' AND received_on BETWEEN $1 AND $2)::text AS other,
       (SELECT COALESCE(SUM(amount), 0) FROM expenses     WHERE deleted_at IS NULL AND spent_on    BETWEEN $1 AND $2)::text AS expenses`,
    [from, to],
  );
  const totals = t[0]!;

  // 2. Balances: everything up to a date (opening balance + all money in − all money out).
  const balanceAt = async (day: string) => {
    const { rows } = await pool.query<{ b: string }>(
      `SELECT ((SELECT COALESCE(SUM(amount), 0) FROM other_income WHERE deleted_at IS NULL AND received_on <= $1)
             + (SELECT COALESCE(SUM(amount), 0) FROM donations    WHERE deleted_at IS NULL AND donated_on  <= $1)
             - (SELECT COALESCE(SUM(amount), 0) FROM expenses     WHERE deleted_at IS NULL AND spent_on    <= $1))::text AS b`,
      [day],
    );
    return rows[0]!.b;
  };
  const balanceNow = await balanceAt(today);
  const balanceAtEnd = await balanceAt(to);
  const { rows: ob } = await pool.query<{ amount: string; received_on: string }>(
    `SELECT amount::text, received_on FROM other_income WHERE kind = 'opening_balance' AND deleted_at IS NULL`,
  );

  // 3. Month by month, for the chart. generate_series makes one row per month, even months with no records.
  const { rows: monthly } = await pool.query(
    `SELECT to_char(m, 'YYYY-MM') AS month,
            ((SELECT COALESCE(SUM(amount), 0) FROM donations    WHERE deleted_at IS NULL AND date_trunc('month', donated_on) = m AND donated_on BETWEEN $1 AND $2)
           + (SELECT COALESCE(SUM(amount), 0) FROM other_income WHERE deleted_at IS NULL AND kind = 'other' AND date_trunc('month', received_on) = m AND received_on BETWEEN $1 AND $2))::text AS income,
            (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE deleted_at IS NULL AND date_trunc('month', spent_on) = m AND spent_on BETWEEN $1 AND $2)::text AS expenses
       FROM generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), interval '1 month') AS m
      ORDER BY m`,
    [from, to],
  );

  // 4. Spending by category during the period (biggest first).
  const { rows: byCategory } = await pool.query(
    `SELECT c.id AS "categoryId", c.name, SUM(e.amount)::text AS amount
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
      WHERE e.deleted_at IS NULL AND e.spent_on BETWEEN $1 AND $2
      GROUP BY c.id, c.name ORDER BY SUM(e.amount) DESC`,
    [from, to],
  );

  // 5. Forecast (simple, honest maths, no AI):
  //    average spending per day over the last 30 days, and how many days the money lasts at that speed.
  const { rows: f } = await pool.query<{ last30: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS last30 FROM expenses
      WHERE deleted_at IS NULL AND spent_on BETWEEN ($1::date - 29) AND $1::date`,
    [today],
  );
  const perDay = Number(f[0]!.last30) / 30;
  const runwayDays = perDay > 0 ? Math.max(0, Math.floor(Number(balanceNow) / perDay)) : null;

  // 6. Reminders: expenses without a receipt, and project budgets that are nearly or already used up.
  const { rows: r } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM expenses WHERE deleted_at IS NULL AND receipt_key IS NULL');
  const { rows: lines } = await pool.query<{ project_id: number; title: string; category: string; planned: string; actual: string }>(
    `SELECT b.project_id, p.title->>'en' AS title, c.name AS category, b.planned_amount::text AS planned,
            COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.project_id = b.project_id AND e.category_id = b.category_id AND e.deleted_at IS NULL), 0)::text AS actual
       FROM project_budget_items b JOIN projects p ON p.id = b.project_id JOIN expense_categories c ON c.id = b.category_id
      ORDER BY p.title->>'en', c.sort_order`,
  );
  const budgetWarnings = lines
    .map((l) => ({ projectId: l.project_id, projectTitle: l.title, category: l.category, planned: l.planned, actual: l.actual, status: budgetStatus(Number(l.planned), Number(l.actual)) }))
    .filter((l) => l.status === 'near' || l.status === 'over');

  const incomeTotal = (Number(totals.donations) + Number(totals.other)).toFixed(2);
  res.json({
    data: {
      period: { from, to },
      income: { donations: totals.donations, other: totals.other, total: incomeTotal },
      expenses: totals.expenses,
      net: (Number(incomeTotal) - Number(totals.expenses)).toFixed(2),
      openingBalance: ob[0] ? { amount: ob[0].amount, date: ob[0].received_on } : null,
      balanceNow,
      balanceAtEnd,
      monthly,
      byCategory,
      forecast: { last30Days: f[0]!.last30, perDay: perDay.toFixed(2), runwayDays },
      missingReceipts: r[0]!.n,
      budgetWarnings,
    },
  });
});

// =====================================================================
// Transactions report: JSON (printable page), CSV and PDF
// =====================================================================
type Txn = {
  date: string; type: 'donation' | 'income' | 'opening' | 'expense'; description: string;
  category: string; project: string; method: string; moneyIn: string | null; moneyOut: string | null;
};

async function transactions(q: Record<string, unknown>) {
  const { from, to } = period(q);
  // One list of money in AND money out, built with UNION ALL (stack the results of several SELECTs).
  const params: unknown[] = [from, to];
  let projectFilter = '';
  if (q.project === 'general') projectFilter = 'AND x.project_id IS NULL';
  else {
    const p = idParam.safeParse(q.project);
    if (p.success) { params.push(p.data); projectFilter = `AND x.project_id = $3`; }
  }
  const { rows } = await pool.query<Txn & { id: number }>(
    `SELECT * FROM (
       SELECT x.id, x.donated_on AS date, 'donation' AS type,
              'Donation from ' || COALESCE(d.name, 'anonymous') AS description, '' AS category,
              x.project_id, x.method::text AS method, x.amount::text AS "moneyIn", NULL AS "moneyOut"
         FROM donations x LEFT JOIN donors d ON d.id = x.donor_id
        WHERE x.deleted_at IS NULL AND x.donated_on BETWEEN $1 AND $2 ${projectFilter}
       UNION ALL
       SELECT x.id, x.received_on, CASE WHEN x.kind = 'opening_balance' THEN 'opening' ELSE 'income' END,
              x.source, '', x.project_id, x.method::text, x.amount::text, NULL
         FROM other_income x
        WHERE x.deleted_at IS NULL AND x.received_on BETWEEN $1 AND $2 ${projectFilter}
       UNION ALL
       SELECT x.id, x.spent_on, 'expense',
              x.description || CASE WHEN x.paid_to <> '' THEN ' (' || x.paid_to || ')' ELSE '' END,
              c.name, x.project_id, x.method::text, NULL, x.amount::text
         FROM expenses x JOIN expense_categories c ON c.id = x.category_id
        WHERE x.deleted_at IS NULL AND x.spent_on BETWEEN $1 AND $2 ${projectFilter}
     ) t
     LEFT JOIN LATERAL (SELECT p.title->>'en' AS project FROM projects p WHERE p.id = t.project_id) pj ON TRUE
     ORDER BY t.date, t.type, t.id`,
    params,
  );
  const data: Txn[] = rows.map((r) => ({
    date: r.date, type: r.type, description: r.description, category: r.category,
    project: (r as unknown as { project: string | null }).project ?? 'General fund',
    method: r.method, moneyIn: r.moneyIn, moneyOut: r.moneyOut,
  }));
  const { rows: s } = await pool.query<{ i: string; o: string }>(
    `SELECT (COALESCE(SUM(t."in"), 0))::text AS i, (COALESCE(SUM(t."out"), 0))::text AS o FROM (
       SELECT x.amount AS "in", 0 AS "out" FROM donations x    WHERE x.deleted_at IS NULL AND x.donated_on  BETWEEN $1 AND $2 ${projectFilter}
       UNION ALL SELECT x.amount, 0      FROM other_income x WHERE x.deleted_at IS NULL AND x.received_on BETWEEN $1 AND $2 ${projectFilter}
       UNION ALL SELECT 0, x.amount      FROM expenses x     WHERE x.deleted_at IS NULL AND x.spent_on    BETWEEN $1 AND $2 ${projectFilter}
     ) t`,
    params,
  );
  let projectName = 'All projects and the general fund';
  if (q.project === 'general') projectName = 'General fund only';
  else if (params.length === 3) {
    const { rows: p } = await pool.query<{ t: string }>(`SELECT title->>'en' AS t FROM projects WHERE id = $1`, [params[2]]);
    projectName = p[0]?.t ?? 'Unknown project';
  }
  const totalIn = s[0]!.i;
  const totalOut = s[0]!.o;
  return { from, to, projectName, rows: data, totalIn, totalOut, net: (Number(totalIn) - Number(totalOut)).toFixed(2) };
}

const TYPE_LABEL: Record<Txn['type'], string> = { donation: 'Donation', income: 'Other income', opening: 'Opening balance', expense: 'Expense' };
const METHOD_LABEL: Record<string, string> = { bank_transfer: 'Bank', online_transfer: 'Online', cash: 'Cash', other: 'Other' };

financeReportsRouter.get('/reports/transactions', async (req, res) => {
  res.json({ data: await transactions(req.query) });
});

/**
 * CSV safety: a cell starting with = + - or @ is run as a FORMULA by Excel ("CSV injection").
 * A description like =HYPERLINK("http://bad...") could trick the person opening the file,
 * so such cells get a ' in front, which makes Excel show them as plain text.
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

financeReportsRouter.get('/reports/transactions.csv', async (req, res) => {
  const r = await transactions(req.query);
  const lines = [
    ['Date', 'Type', 'Description', 'Category', 'Project', 'Method', 'Money in (Rs)', 'Money out (Rs)'],
    ...r.rows.map((x) => [x.date, TYPE_LABEL[x.type], x.description, x.category, x.project, METHOD_LABEL[x.method] ?? x.method, x.moneyIn ?? '', x.moneyOut ?? '']),
    [],
    ['', '', 'TOTAL', '', '', '', r.totalIn, r.totalOut],
    ['', '', 'Money in minus money out', '', '', '', r.net, ''],
  ];
  // The ﻿ "byte order mark" tells Excel the file is UTF-8, so Sinhala and Tamil text shows correctly.
  const body = '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
  sendFile(res, 'text/csv; charset=utf-8', `finance-${r.from}-to-${r.to}.csv`, body);
});

function sendFile(res: Response, type: string, filename: string, body: Buffer | string) {
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Type', type);
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}

// ---------- PDF ----------
// Latin text uses the PDF's built-in Helvetica. Sinhala and Tamil need real fonts, taken from the
// @fontsource packages (OFL licence). Those font files contain ONLY their own script, so mixed text
// like "බත් පැකට් 20ක්" is split into runs and each run is drawn with the right font.
const require = createRequire(import.meta.url);
const fontFile = (pkg: string, file: string) => path.join(path.dirname(require.resolve(`@fontsource/${pkg}/package.json`)), 'files', file);
const SCRIPT_FONTS = {
  sinhala: fontFile('noto-sans-sinhala', 'noto-sans-sinhala-sinhala-400-normal.woff'),
  tamil: fontFile('noto-sans-tamil', 'noto-sans-tamil-tamil-400-normal.woff'),
};
type FontName = 'Helvetica' | 'Helvetica-Bold' | keyof typeof SCRIPT_FONTS;
// A run is a piece of text in one script. \u200C/\u200D (joiners) belong to the Sinhala run.
const RUNS = /([\u0D80-\u0DFF\u200C\u200D]+)|([\u0B80-\u0BFF]+)|([^\u0D80-\u0DFF\u0B80-\u0BFF\u200C\u200D]+)/g;
export function scriptRuns(text: string, bold = false): { text: string; font: FontName }[] {
  const out: { text: string; font: FontName }[] = [];
  for (const m of text.matchAll(RUNS)) {
    out.push({ text: m[0], font: m[1] ? 'sinhala' : m[2] ? 'tamil' : bold ? 'Helvetica-Bold' : 'Helvetica' });
  }
  return out.length ? out : [{ text: '', font: bold ? 'Helvetica-Bold' : 'Helvetica' }];
}
const rs = (v: string | null) => (v === null ? '' : Number(v).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

financeReportsRouter.get('/reports/report.pdf', async (req, res) => {
  const r = await transactions(req.query);
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Abaya Dhana Yathra – finance report' } });
  for (const [name, file] of Object.entries(SCRIPT_FONTS)) doc.registerFont(name, file);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on('end', () => resolve()));

  const left = 40;
  const width = doc.page.width - 80;
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#1B1464').text('Abaya Dhana Yathra – finance report');
  doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor('#141533')
    .text(`Period: ${r.from} to ${r.to}`).text(`Showing: ${r.projectName}`).text(`Created: ${new Date().toISOString().slice(0, 10)}`);
  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(12).text(`Money in: Rs ${rs(r.totalIn)}    Money out: Rs ${rs(r.totalOut)}    Difference: Rs ${rs(r.net)}`);
  doc.moveDown(0.8);

  // A simple table: date | type | description | project | in | out
  const cols = [
    { title: 'Date', w: 62 }, { title: 'Type', w: 70 }, { title: 'Description', w: 165 },
    { title: 'Project / category', w: 110 }, { title: 'In (Rs)', w: 54, right: true }, { title: 'Out (Rs)', w: width - 461, right: true },
  ];
  /** Height of a cell: Sinhala/Tamil letters are taller, so measure with their font when present. */
  const cellHeight = (c: string, w: number, bold: boolean) => {
    const runs = scriptRuns(c, bold);
    const tallest = runs.find((r) => r.font === 'sinhala' || r.font === 'tamil')?.font ?? runs[0]!.font;
    return doc.font(tallest).fontSize(8.5).heightOfString(c || ' ', { width: w });
  };
  /** Draw one cell run by run; "continued" keeps the runs on the same line and wraps them together. */
  const cell = (c: string, x: number, y: number, w: number, right: boolean, bold: boolean) => {
    const runs = scriptRuns(c, bold);
    runs.forEach((r, i) => {
      doc.font(r.font).fontSize(8.5);
      const opts = { width: w, align: right ? ('right' as const) : ('left' as const), continued: i < runs.length - 1 };
      if (i === 0) doc.text(r.text, x, y, opts);
      else doc.text(r.text, opts);
    });
  };
  const row = (cells: string[], bold = false) => {
    const h = Math.max(...cells.map((c, i) => cellHeight(c, cols[i]!.w - 4, bold))) + 6;
    if (doc.y + h > doc.page.height - 50) doc.addPage();
    const y = doc.y;
    let x = left;
    cells.forEach((c, i) => {
      cell(c, x + 2, y + 3, cols[i]!.w - 4, !!cols[i]!.right, bold);
      x += cols[i]!.w;
    });
    doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor('#CDD2EA').stroke();
    doc.x = left;
    doc.y = y + h;
  };
  row(cols.map((c) => c.title), true);
  if (r.rows.length === 0) row(['', '', 'No records in this period.', '', '', '']);
  for (const x of r.rows) {
    row([x.date, TYPE_LABEL[x.type], x.description, x.category ? `${x.project} / ${x.category}` : x.project, rs(x.moneyIn), rs(x.moneyOut)]);
  }
  row(['', '', 'TOTAL', '', rs(r.totalIn), rs(r.totalOut)], true);
  doc.moveDown(1).font('Helvetica').fontSize(8).fillColor('#4E5272')
    .text('Private report for the admin and the Treasurer. Deleted records are not included. The website itself never takes payments.', left);
  doc.end();
  await done;
  sendFile(res, 'application/pdf', `finance-${r.from}-to-${r.to}.pdf`, Buffer.concat(chunks));
});
