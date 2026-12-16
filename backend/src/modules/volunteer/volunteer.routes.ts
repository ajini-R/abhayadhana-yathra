import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { langSchema } from '../../lib/i18n.js';
import { escapeLike, pageMeta, pageQuery } from '../../lib/pagination.js';
import { limiter } from '../../middleware/rateLimit.js';
import { logAction } from '../audit/audit.service.js';
import { BCRYPT_COST } from '../auth/auth.routes.js';
import { notifyAdmins, notifyUsers, volunteerProjectsChanged } from '../realtime/notify.js';
import { photoPath, photoUpload, removePhoto, savePhoto } from './volunteerPhoto.js';

export const POSITIONS = ['member', 'committee_member', 'secretary', 'treasurer', 'chairman'] as const;
const STATUSES = ['pending', 'approved', 'rejected'] as const;
const POSITION_LABEL: Record<(typeof POSITIONS)[number], string> = {
  member: 'Member', committee_member: 'Committee member', secretary: 'Secretary', treasurer: 'Treasurer', chairman: 'Chairman',
};

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
// Forms with a file arrive as "multipart" text, so a tick box comes as the text "true" or "false".
const formBoolean = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

// The fields a volunteer fills in (used by "register" and by "edit my profile").
const profileFields = {
  name: z.string().trim().min(2, 'Please enter your name').max(100),
  phone: z.string().trim().min(7, 'Please enter a phone number').max(30).regex(/^[+\d][\d\s-]*$/, 'Use digits, spaces, + or - only'),
  city: z.string().trim().min(2, 'Please enter your town or city').max(80),
  skills: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
  availability: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
  motivation: z.string().trim().min(10, 'Please write at least 10 characters').max(1000),
};

/** The columns the ADMIN may see. Built once so every admin route returns the same shape. */
const ADMIN_COLUMNS = `u.id, u.name, u.email, u.status, u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt",
  p.phone, p.city, p.skills, p.availability, p.motivation, p.language,
  p.org_position AS "position", p.reviewed_at AS "reviewedAt",
  (p.photo_key IS NOT NULL) AS "hasPhoto", p.photo_public_consent AS "photoConsent"`;
const FROM = `FROM users u JOIN volunteer_profiles p ON p.user_id = u.id WHERE u.role = 'volunteer'`;

// =====================================================================
// Public: apply to volunteer   POST /api/volunteer/register
// =====================================================================
export const volunteerRegisterRouter = Router();

const registerBody = z.object({
  ...profileFields,
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(200),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
  language: langSchema.default('en'),
  // "You may show my photo and name on the pages of projects I help with." Off unless they tick it.
  photoConsent: formBoolean.default(false),
  // Honeypot: real people never see or fill this field. Bots usually do.
  website: z.string().max(500).optional(),
});

const registerLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: 'Too many applications from this connection. Please try again in an hour.',
});

// The photo arrives as a file in a "multipart" form (field name: photo), together with the text fields.
volunteerRegisterRouter.post('/', registerLimiter, photoUpload.single('photo'), async (req, res) => {
  const b = registerBody.parse(req.body);

  // A bot filled the hidden field: pretend it worked, store nothing.
  if (b.website) return void res.status(201).json({ data: { received: true } });

  if (!req.file) throw badRequest('Please add a photo of yourself.', { photo: 'Please add a photo of yourself' });

  // Check and save the photo first (it refuses anything that is not a real image).
  const photoKey = await savePhoto(req.file.buffer);
  const hash = await bcrypt.hash(b.password, BCRYPT_COST);

  // A transaction: the account and the profile are saved together, or not at all.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // role and status are written on purpose (never taken from the browser):
    // every new volunteer starts as "pending" and cannot sign in until approved.
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, name, role, status) VALUES ($1, $2, $3, 'volunteer', 'pending')
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [b.email, hash, b.name],
    );
    const userId = rows[0]?.id;
    if (!userId) {
      throw conflict('An account with this email already exists. Please sign in, or contact us if you need help.');
    }
    await client.query(
      `INSERT INTO volunteer_profiles (user_id, phone, city, skills, availability, motivation, language,
                                       photo_key, photo_public_consent, photo_consent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9 THEN now() END)`,
      [userId, b.phone, b.city, b.skills ?? '', b.availability ?? '', b.motivation, b.language, photoKey, b.photoConsent],
    );
    await client.query(
      'INSERT INTO audit_logs (admin_id, action, entity_type, entity_id) VALUES (NULL, $1, $2, $3)',
      ['volunteer.applied', 'user', String(userId)],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    await removePhoto(photoKey); // nothing was saved, so do not keep the file either
    throw err;
  } finally {
    client.release();
  }
  // Step 10: tell the admin at once (saved + live).
  await notifyAdmins({ type: 'volunteer.applied', data: { name: b.name }, link: '/admin/volunteers' });
  // We do NOT sign them in: they must wait for the admin's approval.
  res.status(201).json({ data: { received: true } });
});

// =====================================================================
// Approved volunteer: my own profile   /api/volunteer/me
// =====================================================================
export const volunteerSelfRouter = Router();

const SELF_COLUMNS = `u.id, u.name, u.email, p.phone, p.city, p.skills, p.availability, p.motivation,
  p.org_position AS "position", u.created_at AS "createdAt",
  (p.photo_key IS NOT NULL) AS "hasPhoto", p.photo_public_consent AS "photoConsent"`;

volunteerSelfRouter.get('/me', async (req, res) => {
  const { rows } = await pool.query(`SELECT ${SELF_COLUMNS} ${FROM} AND u.id = $1`, [req.user!.id]);
  if (!rows[0]) throw notFound('Volunteer profile');
  res.json({ data: rows[0] });
});

// A volunteer may edit their own details, but NEVER their role, status or position.
// Those keys are simply not in this schema, so anything the browser sends for them is dropped.
const selfPatchBody = z.object({ ...profileFields, photoConsent: z.boolean() }).partial();

volunteerSelfRouter.patch('/me', async (req, res) => {
  const b = selfPatchBody.parse(req.body);
  const id = req.user!.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (b.name !== undefined) await client.query('UPDATE users SET name = $1 WHERE id = $2', [b.name, id]);
    await client.query(
      `UPDATE volunteer_profiles SET
         phone = COALESCE($2, phone), city = COALESCE($3, city), skills = COALESCE($4, skills),
         availability = COALESCE($5, availability), motivation = COALESCE($6, motivation)
       WHERE user_id = $1`,
      [id, b.phone ?? null, b.city ?? null, b.skills ?? null, b.availability ?? null, b.motivation ?? null],
    );
    // Permission to show the photo can be given or taken back at any time.
    if (b.photoConsent !== undefined) {
      const { rows: ph } = await client.query<{ photo_key: string | null }>('SELECT photo_key FROM volunteer_profiles WHERE user_id = $1', [id]);
      if (b.photoConsent && !ph[0]?.photo_key) throw badRequest('Add a photo first.', { photoConsent: 'Add a photo first' });
      await client.query(
        `UPDATE volunteer_profiles SET photo_public_consent = $2,
           photo_consent_at = CASE WHEN $2 THEN now() ELSE photo_consent_at END
         WHERE user_id = $1`,
        [id, b.photoConsent],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await pool.query(
    'INSERT INTO audit_logs (admin_id, action, entity_type, entity_id) VALUES ($1, $2, $3, $4)',
    [id, 'volunteer.profile_updated', 'user', String(id)],
  );
  // Their name or photo consent may show on project pages: refresh those pages live.
  await volunteerProjectsChanged(id);
  const { rows } = await pool.query(`SELECT ${SELF_COLUMNS} ${FROM} AND u.id = $1`, [id]);
  res.json({ data: rows[0] });
});

/** Send a private photo file. Never cached by shared caches, never indexed. */
function sendPhoto(res: import('express').Response, key: string | null | undefined) {
  if (!key) throw notFound('Photo');
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex');
  res.type('image/webp');
  res.sendFile(photoPath(key));
}

volunteerSelfRouter.get('/me/photo', async (req, res) => {
  const { rows } = await pool.query<{ photo_key: string | null }>('SELECT photo_key FROM volunteer_profiles WHERE user_id = $1', [req.user!.id]);
  sendPhoto(res, rows[0]?.photo_key);
});

// Replace my photo. The old file is deleted.
volunteerSelfRouter.post('/me/photo', photoUpload.single('photo'), async (req, res) => {
  if (!req.file) throw badRequest('Choose a photo to upload.', { photo: 'Choose a photo to upload' });
  const id = req.user!.id;
  const { rows } = await pool.query<{ photo_key: string | null }>('SELECT photo_key FROM volunteer_profiles WHERE user_id = $1', [id]);
  const oldKey = rows[0]?.photo_key;
  const key = await savePhoto(req.file.buffer);
  await pool.query('UPDATE volunteer_profiles SET photo_key = $1 WHERE user_id = $2', [key, id]);
  await removePhoto(oldKey);
  await pool.query(
    'INSERT INTO audit_logs (admin_id, action, entity_type, entity_id) VALUES ($1, $2, $3, $4)',
    [id, 'volunteer.photo_changed', 'user', String(id)],
  );
  await volunteerProjectsChanged(id);
  const { rows: out } = await pool.query(`SELECT ${SELF_COLUMNS} ${FROM} AND u.id = $1`, [id]);
  res.json({ data: out[0] });
});

// =====================================================================
// Admin: review and manage volunteers   /api/admin/volunteers
// =====================================================================
export const volunteersAdminRouter = Router();
const idParam = z.coerce.number().int().positive();

async function loadForAdmin(id: number) {
  const { rows } = await pool.query(`SELECT ${ADMIN_COLUMNS} ${FROM} AND u.id = $1`, [id]);
  if (!rows[0]) throw notFound('Volunteer');
  return rows[0] as { id: number; name: string; status: (typeof STATUSES)[number]; position: (typeof POSITIONS)[number] };
}

volunteersAdminRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  const status = z.enum(STATUSES).safeParse(req.query.status);
  if (status.success) { params.push(status.data); where.push(`u.status = $${params.length}`); }
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    params.push(`%${escapeLike(req.query.q.trim().slice(0, 100))}%`);
    where.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR p.city ILIKE $${params.length} OR p.skills ILIKE $${params.length})`);
  }
  const w = where.length ? ` AND ${where.join(' AND ')}` : '';
  // Waiting first (oldest first, so nobody is forgotten), then everyone else (newest first).
  const { rows } = await pool.query(
    `SELECT ${ADMIN_COLUMNS} ${FROM}${w}
      ORDER BY (u.status = 'pending') DESC,
               CASE WHEN u.status = 'pending' THEN u.created_at END ASC,
               u.created_at DESC, u.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: c } = await pool.query<{ total: number }>(`SELECT count(*)::int AS total ${FROM}${w}`, params);
  const { rows: p } = await pool.query<{ n: number }>(`SELECT count(*)::int AS n ${FROM} AND u.status = 'pending'`);
  res.json({ data: rows, meta: { ...pageMeta(page, limit, c[0]?.total ?? 0), pending: p[0]?.n ?? 0 } });
});

volunteersAdminRouter.get('/:id', async (req, res) => {
  res.json({ data: await loadForAdmin(idParam.parse(req.params.id)) });
});

volunteersAdminRouter.get('/:id/photo', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query<{ photo_key: string | null }>(
    `SELECT p.photo_key ${FROM} AND u.id = $1`,
    [id],
  );
  sendPhoto(res, rows[0]?.photo_key);
});

volunteersAdminRouter.post('/:id/approve', async (req, res) => {
  const id = idParam.parse(req.params.id);
  await loadForAdmin(id);
  await pool.query(`UPDATE users SET status = 'approved' WHERE id = $1 AND role = 'volunteer'`, [id]);
  await pool.query('UPDATE volunteer_profiles SET reviewed_at = now(), reviewed_by = $2 WHERE user_id = $1', [id, req.admin!.id]);
  await logAction(req.admin!.id, 'volunteer.approved', 'user', id);
  // They cannot be online yet (they could not sign in), so the saved message waits for their first sign-in.
  await notifyUsers([id], { type: 'volunteer.approved', link: '/volunteer/me' });
  res.json({ data: await loadForAdmin(id) });
});

volunteersAdminRouter.post('/:id/reject', async (req, res) => {
  const id = idParam.parse(req.params.id);
  await loadForAdmin(id);
  await pool.query(`UPDATE users SET status = 'rejected' WHERE id = $1 AND role = 'volunteer'`, [id]);
  // A rejected person cannot hold an office, so the position goes back to "member".
  await pool.query(
    `UPDATE volunteer_profiles SET org_position = 'member', reviewed_at = now(), reviewed_by = $2 WHERE user_id = $1`,
    [id, req.admin!.id],
  );
  await logAction(req.admin!.id, 'volunteer.rejected', 'user', id);
  res.json({ data: await loadForAdmin(id) });
});

const positionBody = z.object({ position: z.enum(POSITIONS) });

volunteersAdminRouter.patch('/:id/position', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { position } = positionBody.parse(req.body);
  const v = await loadForAdmin(id);
  if (v.status !== 'approved') throw badRequest('Approve this volunteer before giving them a position.');
  try {
    await pool.query('UPDATE volunteer_profiles SET org_position = $1 WHERE user_id = $2', [position, id]);
  } catch (err) {
    // 23505 = "unique violation": the partial unique index says this office is already taken.
    if ((err as { code?: string }).code === '23505') {
      const { rows } = await pool.query<{ name: string }>(
        `SELECT u.name FROM volunteer_profiles p JOIN users u ON u.id = p.user_id WHERE p.org_position = $1`,
        [position],
      );
      const label = POSITION_LABEL[position];
      throw conflict(`${rows[0]?.name ?? 'Someone'} is already the ${label}. Change their position first.`);
    }
    throw err;
  }
  await logAction(req.admin!.id, 'volunteer.position_changed', 'user', id, { position });
  if (position !== v.position) {
    await notifyUsers([id], { type: 'volunteer.position', data: { position }, link: position === 'treasurer' ? '/finance' : '/volunteer/me' });
  }
  res.json({ data: await loadForAdmin(id) });
});

// Privacy request: permanently delete a volunteer's account and profile.
volunteersAdminRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  await loadForAdmin(id);
  const { rows } = await pool.query<{ photo_key: string | null }>('SELECT photo_key FROM volunteer_profiles WHERE user_id = $1', [id]);
  // Only ever deletes a volunteer, never an admin (the WHERE makes sure).
  await pool.query(`DELETE FROM users WHERE id = $1 AND role = 'volunteer'`, [id]);
  await removePhoto(rows[0]?.photo_key); // the photo file goes too
  await logAction(req.admin!.id, 'volunteer.deleted', 'user', id);
  res.json({ data: { ok: true } });
});
