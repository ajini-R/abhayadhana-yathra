import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { langSchema, pick } from '../../lib/i18n.js';
import { escapeLike, pageMeta, pageQuery } from '../../lib/pagination.js';
import { logAction } from '../audit/audit.service.js';
// Donor photos use the same PRIVATE photo folder and checks as volunteer photos.
import { photoPath, photoUpload, removePhoto, savePhoto } from '../volunteer/volunteerPhoto.js';

/**
 * Step 8: donors and donations.
 *
 * The website takes NO payments (AGENTS.md rule 1). Money is given outside the site
 * (bank transfer, cash...). The admin only RECORDS it here, so the organisation can be open about money.
 *
 * Privacy by default: a donor is shown on the public Donors page only with their consent,
 * and their amount and photo each need a separate "yes".
 */

const idParam = z.coerce.number().int().positive();
export const METHODS = ['bank_transfer', 'cash', 'online_transfer', 'other'] as const;

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());

/** Today's date in Sri Lanka as "YYYY-MM-DD" (the server itself may run in another time zone). */
export function todayInSriLanka(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

/**
 * Money arrives as text like "5000" or "5000.50" and is sent to PostgreSQL as TEXT.
 * Why not a JavaScript number? Numbers are binary floats: 0.1 + 0.2 = 0.30000000000000004.
 * NUMERIC(12,2) in the database does the exact decimal maths.
 */
const amountSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim().replace(/,/g, ''))
  .refine((v) => /^\d{1,10}(\.\d{1,2})?$/.test(v), 'Enter an amount in rupees, like 5000 or 5000.50')
  .refine((v) => Number(v) > 0, 'The amount must be more than 0');

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date')
  .refine((d) => !Number.isNaN(Date.parse(d)), 'Choose a real date')
  .refine((d) => d <= todayInSriLanka(), 'The date cannot be in the future');

// =====================================================================
// Public: the Donors page   GET /api/donors
// =====================================================================
export const donorsPublicRouter = Router();

donorsPublicRouter.get('/', async (req, res) => {
  const lang = langSchema.catch('en').parse(req.query.lang);
  const { page, limit } = pageQuery.parse({ limit: 50, ...req.query });
  // ONLY public donors. Phone, email, city, the real name (when a public name is set),
  // notes, single donations and dates are never selected here.
  // The total is calculated by the database (SUM) and returned only with "show_amount" consent.
  const { rows } = await pool.query<{
    id: number; name: string; message: string; show_photo: boolean; show_amount: boolean; total: string | null; last: string | null;
  }>(
    `SELECT d.id, COALESCE(d.public_name, d.name) AS name, d.public_message AS message,
            d.show_photo, d.show_amount,
            (SELECT SUM(x.amount)::text FROM donations x WHERE x.donor_id = d.id AND x.deleted_at IS NULL) AS total,
            (SELECT MAX(x.donated_on)   FROM donations x WHERE x.donor_id = d.id AND x.deleted_at IS NULL) AS last
       FROM donors d
      WHERE d.is_public = TRUE
      ORDER BY last DESC NULLS LAST, d.id DESC
      LIMIT $1 OFFSET $2`,
    [limit, (page - 1) * limit],
  );
  // Which PUBLISHED projects each donor supported (drafts stay hidden).
  const ids = rows.map((r) => r.id);
  const { rows: links } = ids.length
    ? await pool.query<{ donor_id: number; slug: string; title: unknown }>(
        `SELECT DISTINCT x.donor_id, p.slug, p.title
           FROM donations x JOIN projects p ON p.id = x.project_id
          WHERE x.donor_id = ANY($1::bigint[]) AND x.deleted_at IS NULL AND p.status = 'published'`,
        [ids],
      )
    : { rows: [] };
  const { rows: c } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM donors WHERE is_public = TRUE');

  res.json({
    data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      message: r.message || null,
      photoUrl: r.show_photo ? `/api/donor-photos/${r.id}` : null,
      totalGiven: r.show_amount ? (r.total ?? '0.00') : null,
      projects: links.filter((l) => l.donor_id === r.id).map((l) => ({ slug: l.slug, title: pick(l.title, lang) })),
    })),
    meta: pageMeta(page, limit, c[0]?.n ?? 0),
  });
});

// Public photo, ONLY when the donor is public and allowed their photo.  GET /api/donor-photos/:id
export const donorPhotoPublicRouter = Router();

donorPhotoPublicRouter.get('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query<{ photo_key: string }>(
    'SELECT photo_key FROM donors WHERE id = $1 AND is_public = TRUE AND show_photo = TRUE AND photo_key IS NOT NULL',
    [id],
  );
  // Same answer for "no such donor" and "no consent", so nothing is revealed.
  if (!rows[0]) throw notFound('Photo');
  // Short cache: if they take back consent, the photo disappears within a minute.
  res.set('Cache-Control', 'public, max-age=60');
  res.set('X-Robots-Tag', 'noindex');
  res.type('image/webp');
  res.sendFile(photoPath(rows[0].photo_key));
});

// =====================================================================
// Admin: donors   /api/admin/donors
// =====================================================================
export const donorsAdminRouter = Router();

const DONOR_COLUMNS = `d.id, d.name, d.public_name AS "publicName", d.phone, d.email, d.city, d.note,
  d.public_message AS "publicMessage", (d.photo_key IS NOT NULL) AS "hasPhoto",
  d.is_public AS "isPublic", d.show_amount AS "showAmount", d.show_photo AS "showPhoto",
  d.consent_at AS "consentAt", d.created_at AS "createdAt",
  COALESCE((SELECT SUM(x.amount) FROM donations x WHERE x.donor_id = d.id AND x.deleted_at IS NULL), 0)::text AS "totalGiven",
  (SELECT count(*)::int FROM donations x WHERE x.donor_id = d.id AND x.deleted_at IS NULL) AS "donationCount",
  (SELECT MAX(x.donated_on) FROM donations x WHERE x.donor_id = d.id AND x.deleted_at IS NULL) AS "lastDonationOn"`;

const donorFields = {
  name: z.string().trim().min(2, 'Please enter the donor’s name').max(120),
  publicName: z.preprocess(emptyToNull, z.string().trim().min(2, 'Use at least 2 characters').max(120).nullable().optional()),
  phone: z.preprocess(emptyToNull, z.string().trim().max(30).regex(/^[+\d][\d\s-]*$/, 'Use digits, spaces, + or - only').nullable().optional()),
  email: z.preprocess(emptyToNull, z.string().trim().toLowerCase().email('Enter a valid email address').max(200).nullable().optional()),
  city: optionalText(80),
  note: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  showAmount: z.boolean().optional(),
  showPhoto: z.boolean().optional(),
};
const createDonor = z.object(donorFields);
const updateDonor = z.object(donorFields).partial();

type DonorRow = { id: number; name: string; isPublic: boolean; showAmount: boolean; showPhoto: boolean; hasPhoto: boolean };

async function loadDonor(id: number) {
  const { rows } = await pool.query(`SELECT ${DONOR_COLUMNS} FROM donors d WHERE d.id = $1`, [id]);
  if (!rows[0]) throw notFound('Donor');
  return rows[0] as DonorRow & Record<string, unknown>;
}

/**
 * Work out the three consent switches together, so they always make sense:
 * - "amount" and "photo" are only possible when the donor is public at all;
 * - "photo" needs a photo.
 * The database has CHECK rules for the same things, as a second safety net.
 */
function consent(next: { isPublic: boolean; showAmount: boolean; showPhoto: boolean }, hasPhoto: boolean) {
  const isPublic = next.isPublic;
  const showAmount = isPublic && next.showAmount;
  const showPhoto = isPublic && next.showPhoto;
  if (showPhoto && !hasPhoto) throw badRequest('Add a photo before allowing it to be shown.', { showPhoto: 'Add a photo first' });
  return { isPublic, showAmount, showPhoto };
}

// List, newest first, with each donor's total. ?q= searches name, public name, phone, email and town.
donorsAdminRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    params.push(`%${escapeLike(req.query.q.trim().slice(0, 100))}%`);
    const p = `$${params.length}`;
    where.push(`(d.name ILIKE ${p} OR d.public_name ILIKE ${p} OR d.phone ILIKE ${p} OR d.email ILIKE ${p} OR d.city ILIKE ${p})`);
  }
  if (req.query.public === 'yes') where.push('d.is_public = TRUE');
  if (req.query.public === 'no') where.push('d.is_public = FALSE');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT ${DONOR_COLUMNS} FROM donors d ${w} ORDER BY d.created_at DESC, d.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: c } = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM donors d ${w}`, params);
  res.json({ data: rows, meta: pageMeta(page, limit, c[0]?.n ?? 0) });
});

// Every donor's id and name, for the "Who gave it?" list in the donation form.
donorsAdminRouter.get('/options', async (_req, res) => {
  const { rows } = await pool.query('SELECT id, name, public_name AS "publicName" FROM donors ORDER BY name LIMIT 2000');
  res.json({ data: rows });
});

donorsAdminRouter.post('/', async (req, res) => {
  const b = createDonor.parse(req.body);
  const c = consent({ isPublic: b.isPublic ?? false, showAmount: b.showAmount ?? false, showPhoto: b.showPhoto ?? false }, false);
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO donors (name, public_name, phone, email, city, note, public_message, is_public, show_amount, show_photo, consent_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $8 THEN now() END, $11) RETURNING id`,
    [b.name, b.publicName ?? null, b.phone ?? null, b.email ?? null, b.city ?? null, b.note ?? '', b.publicMessage ?? '',
      c.isPublic, c.showAmount, c.showPhoto, req.admin!.id],
  );
  const id = rows[0]!.id;
  await logAction(req.admin!.id, 'donor.created', 'donor', id, { public: c.isPublic });
  res.status(201).json({ data: await loadDonor(id) });
});

// One donor with all their (not deleted) donations.
donorsAdminRouter.get('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const donor = await loadDonor(id);
  const { rows } = await pool.query(
    `SELECT ${DONATION_COLUMNS} ${DONATION_FROM} WHERE x.donor_id = $1 AND x.deleted_at IS NULL
      ORDER BY x.donated_on DESC, x.id DESC`,
    [id],
  );
  res.json({ data: { ...donor, donations: rows } });
});

donorsAdminRouter.patch('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = updateDonor.parse(req.body);
  const old = await loadDonor(id);
  const c = consent({
    isPublic: b.isPublic ?? old.isPublic,
    showAmount: b.showAmount ?? old.showAmount,
    showPhoto: b.showPhoto ?? old.showPhoto,
  }, old.hasPhoto);
  // Only the fields that were sent are changed. Column names are fixed text, never from the browser.
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  if (b.name !== undefined) set('name', b.name);
  if (b.publicName !== undefined) set('public_name', b.publicName);
  if (b.phone !== undefined) set('phone', b.phone);
  if (b.email !== undefined) set('email', b.email);
  if (b.city !== undefined) set('city', b.city);
  if (b.note !== undefined) set('note', b.note);
  if (b.publicMessage !== undefined) set('public_message', b.publicMessage);
  set('is_public', c.isPublic);
  set('show_amount', c.showAmount);
  set('show_photo', c.showPhoto);
  // A new "yes" gets a new date: this is the proof of when the donor agreed.
  if (c.isPublic && !old.isPublic) sets.push('consent_at = now()');
  params.push(id);
  await pool.query(`UPDATE donors SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  const changed = Object.keys(b);
  await logAction(req.admin!.id, 'donor.updated', 'donor', id, { changed, public: c.isPublic, showAmount: c.showAmount, showPhoto: c.showPhoto });
  res.json({ data: await loadDonor(id) });
});

// Privacy request: delete the donor's details for good. Their donations STAY (so the totals stay true)
// but become anonymous (the foreign key is ON DELETE SET NULL).
donorsAdminRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  await loadDonor(id);
  const { rows } = await pool.query<{ photo_key: string | null }>('DELETE FROM donors WHERE id = $1 RETURNING photo_key', [id]);
  await removePhoto(rows[0]?.photo_key);
  await logAction(req.admin!.id, 'donor.deleted', 'donor', id);
  res.json({ data: { ok: true } });
});

// ---------- Donor photo (private file) ----------
donorsAdminRouter.get('/:id/photo', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query<{ photo_key: string | null }>('SELECT photo_key FROM donors WHERE id = $1', [id]);
  if (!rows[0]?.photo_key) throw notFound('Photo');
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex');
  res.type('image/webp');
  res.sendFile(photoPath(rows[0].photo_key));
});

donorsAdminRouter.post('/:id/photo', photoUpload.single('photo'), async (req, res) => {
  const id = idParam.parse(req.params.id);
  if (!req.file) throw badRequest('Choose a photo to upload.', { photo: 'Choose a photo to upload' });
  await loadDonor(id);
  const { rows } = await pool.query<{ photo_key: string | null }>('SELECT photo_key FROM donors WHERE id = $1', [id]);
  const key = await savePhoto(req.file.buffer);
  await pool.query('UPDATE donors SET photo_key = $1 WHERE id = $2', [key, id]);
  await removePhoto(rows[0]?.photo_key);
  await logAction(req.admin!.id, 'donor.photo_changed', 'donor', id);
  res.json({ data: await loadDonor(id) });
});

donorsAdminRouter.delete('/:id/photo', async (req, res) => {
  const id = idParam.parse(req.params.id);
  await loadDonor(id);
  // Without a photo there is nothing to show, so "show my photo" is switched off in the same statement.
  const { rows } = await pool.query<{ photo_key: string | null }>(
    `UPDATE donors d SET photo_key = NULL, show_photo = FALSE FROM donors old
      WHERE d.id = $1 AND old.id = d.id RETURNING old.photo_key`,
    [id],
  );
  await removePhoto(rows[0]?.photo_key);
  await logAction(req.admin!.id, 'donor.photo_removed', 'donor', id);
  res.json({ data: await loadDonor(id) });
});

// =====================================================================
// Admin: donations   /api/admin/donations
// =====================================================================
export const donationsAdminRouter = Router();

const DONATION_COLUMNS = `x.id, x.amount::text AS amount, x.donated_on AS "donatedOn", x.method, x.note,
  x.donor_id AS "donorId", COALESCE(d.public_name, d.name) AS "donorShownAs", d.name AS "donorName",
  x.project_id AS "projectId", p.title->>'en' AS "projectTitle",
  x.recorded_by AS "recordedById", u.name AS "recordedBy", x.created_at AS "createdAt",
  x.deleted_at AS "deletedAt"`;
const DONATION_FROM = `FROM donations x
  LEFT JOIN donors d   ON d.id = x.donor_id
  LEFT JOIN projects p ON p.id = x.project_id
  LEFT JOIN users u    ON u.id = x.recorded_by`;

const donationFields = {
  donorId: z.coerce.number().int().positive().nullable().optional(),     // null = anonymous
  projectId: z.coerce.number().int().positive().nullable().optional(),   // null = general fund
  amount: amountSchema,
  donatedOn: dateSchema,
  method: z.enum(METHODS).default('bank_transfer'),
  note: z.string().trim().max(500).optional(),
};
const createDonation = z.object(donationFields);
const updateDonation = z.object(donationFields).partial().extend({ method: z.enum(METHODS).optional() });

async function checkLinks(donorId: number | null | undefined, projectId: number | null | undefined) {
  if (donorId) {
    const { rowCount } = await pool.query('SELECT 1 FROM donors WHERE id = $1', [donorId]);
    if (!rowCount) throw badRequest('That donor no longer exists.', { donorId: 'Choose a donor from the list' });
  }
  if (projectId) {
    const { rowCount } = await pool.query('SELECT 1 FROM projects WHERE id = $1', [projectId]);
    if (!rowCount) throw badRequest('That project no longer exists.', { projectId: 'Choose a project from the list' });
  }
}

async function loadDonation(id: number, includeDeleted = false) {
  const { rows } = await pool.query(
    `SELECT ${DONATION_COLUMNS} ${DONATION_FROM} WHERE x.id = $1 ${includeDeleted ? '' : 'AND x.deleted_at IS NULL'}`,
    [id],
  );
  if (!rows[0]) throw notFound('Donation');
  return rows[0] as { id: number; amount: string; deletedAt: string | null } & Record<string, unknown>;
}

// List with filters. The SUM of what is shown comes back in meta.totalAmount.
//   ?donor=<id>|anonymous   ?project=<id>|general   ?from=YYYY-MM-DD   ?to=YYYY-MM-DD   ?deleted=yes
donationsAdminRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const params: unknown[] = [];
  const where: string[] = [req.query.deleted === 'yes' ? 'x.deleted_at IS NOT NULL' : 'x.deleted_at IS NULL'];
  const add = (sql: (p: string) => string, v: unknown) => { params.push(v); where.push(sql(`$${params.length}`)); };

  if (req.query.donor === 'anonymous') where.push('x.donor_id IS NULL');
  else { const d = idParam.safeParse(req.query.donor); if (d.success) add((p) => `x.donor_id = ${p}`, d.data); }
  if (req.query.project === 'general') where.push('x.project_id IS NULL');
  else { const p = idParam.safeParse(req.query.project); if (p.success) add((q) => `x.project_id = ${q}`, p.data); }
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  const from = date.safeParse(req.query.from);
  if (from.success) add((p) => `x.donated_on >= ${p}::date`, from.data);
  const to = date.safeParse(req.query.to);
  if (to.success) add((p) => `x.donated_on <= ${p}::date`, to.data);

  const w = `WHERE ${where.join(' AND ')}`;
  const { rows } = await pool.query(
    `SELECT ${DONATION_COLUMNS} ${DONATION_FROM} ${w} ORDER BY x.donated_on DESC, x.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: s } = await pool.query<{ n: number; total: string }>(
    `SELECT count(*)::int AS n, COALESCE(SUM(x.amount), 0)::text AS total FROM donations x ${w}`,
    params,
  );
  res.json({ data: rows, meta: { ...pageMeta(page, limit, s[0]?.n ?? 0), totalAmount: s[0]?.total ?? '0.00' } });
});

donationsAdminRouter.post('/', async (req, res) => {
  const b = createDonation.parse(req.body);
  await checkLinks(b.donorId, b.projectId);
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO donations (donor_id, project_id, amount, donated_on, method, note, recorded_by)
     VALUES ($1,$2,$3::numeric,$4,$5,$6,$7) RETURNING id`,
    [b.donorId ?? null, b.projectId ?? null, b.amount, b.donatedOn, b.method, b.note ?? '', req.admin!.id],
  );
  const id = rows[0]!.id;
  await logAction(req.admin!.id, 'donation.recorded', 'donation', id, { amount: b.amount, donorId: b.donorId ?? null, projectId: b.projectId ?? null });
  res.status(201).json({ data: await loadDonation(id) });
});

donationsAdminRouter.patch('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = updateDonation.parse(req.body);
  const old = await loadDonation(id);
  await checkLinks(b.donorId, b.projectId);
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (col: string, v: unknown, cast = '') => { params.push(v); sets.push(`${col} = $${params.length}${cast}`); };
  if (b.donorId !== undefined) set('donor_id', b.donorId);
  if (b.projectId !== undefined) set('project_id', b.projectId);
  if (b.amount !== undefined) set('amount', b.amount, '::numeric');
  if (b.donatedOn !== undefined) set('donated_on', b.donatedOn);
  if (b.method !== undefined) set('method', b.method);
  if (b.note !== undefined) set('note', b.note);
  if (sets.length) {
    params.push(id);
    await pool.query(`UPDATE donations SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  }
  // The audit log keeps the old amount, so a changed number can always be traced.
  await logAction(req.admin!.id, 'donation.updated', 'donation', id, { changed: Object.keys(b), oldAmount: old.amount, newAmount: b.amount ?? old.amount });
  res.json({ data: await loadDonation(id) });
});

// "Delete" only hides the record (soft delete). It can be brought back with /restore.
donationsAdminRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const old = await loadDonation(id);
  await pool.query('UPDATE donations SET deleted_at = now(), deleted_by = $2 WHERE id = $1', [id, req.admin!.id]);
  await logAction(req.admin!.id, 'donation.deleted', 'donation', id, { amount: old.amount });
  res.json({ data: { ok: true } });
});

donationsAdminRouter.post('/:id/restore', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const old = await loadDonation(id, true);
  if (!old.deletedAt) throw badRequest('This donation is not deleted.');
  await pool.query('UPDATE donations SET deleted_at = NULL, deleted_by = NULL WHERE id = $1', [id]);
  await logAction(req.admin!.id, 'donation.restored', 'donation', id, { amount: old.amount });
  res.json({ data: await loadDonation(id) });
});
