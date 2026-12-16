import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { langSchema, pick } from '../../lib/i18n.js';
import { escapeLike, pageMeta, pageQuery } from '../../lib/pagination.js';
import { SLUG_REGEX } from '../../lib/slug.js';
import { limiter } from '../../middleware/rateLimit.js';
import { logAction } from '../audit/audit.service.js';
import { notifyAdmins } from '../realtime/notify.js';

const TYPES = ['testimonial', 'suggestion', 'complaint'] as const;
const STATUSES = ['pending', 'approved', 'rejected', 'resolved', 'archived'] as const;
// Step 7: WHO wrote it. (TYPES above is WHAT it is.)
export const AUTHORS = ['visitor', 'beneficiary', 'volunteer', 'donor'] as const;
type Author = (typeof AUTHORS)[number];

/** People the charity helped must never be shown under their real name. */
function isRealName(displayName: string | null | undefined, name: string | null | undefined) {
  return !!displayName && !!name && displayName.trim().toLowerCase() === name.trim().toLowerCase();
}
const REAL_NAME_MESSAGE = 'For people we helped, please do not use the real name. Use a description such as "A mother from Anuradhapura".';

async function publishedProjectExists(id: number) {
  const { rowCount } = await pool.query(`SELECT 1 FROM projects WHERE id = $1 AND status = 'published'`, [id]);
  return !!rowCount;
}

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

// ---------- Public: submit feedback ----------
export const feedbackSubmitRouter = Router();

const submitBody = z.object({
  type: z.enum(TYPES),
  message: z.string().trim().min(10, 'Please write at least 10 characters').max(2000),
  name: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  email: z.preprocess(emptyToUndefined, z.string().trim().toLowerCase().email().max(200).optional()),
  phone: z.preprocess(emptyToUndefined, z.string().trim().max(30).optional()),
  language: langSchema.default('en'),
  wantsReply: z.boolean().default(false),
  displayName: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
  displayRelationship: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
  publicationConsent: z.boolean().default(false),
  relationshipConsent: z.boolean().default(false),
  authorType: z.enum(AUTHORS).default('visitor'),
  projectId: z.number().int().positive().nullable().optional(),
  // Honeypot: real people never see or fill this field. Bots usually do.
  website: z.string().max(500).optional(),
});

const submitLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: 'You have sent several messages already. Please try again in an hour.',
});

feedbackSubmitRouter.post('/', submitLimiter, async (req, res) => {
  const b = submitBody.parse(req.body);

  // A bot filled the hidden field: pretend it worked, store nothing.
  if (b.website) return void res.status(201).json({ data: { received: true } });

  if (b.wantsReply && !b.email) throw badRequest('Please add your email so we can reply.', { email: 'Email is required for a reply' });

  // NEVER trust the browser: consent only exists for testimonials, whatever was sent.
  if (b.projectId && !(await publishedProjectExists(b.projectId))) {
    throw badRequest('That project was not found.', { projectId: 'Choose a project from the list' });
  }

  const isTestimonial = b.type === 'testimonial';
  const publicationConsent = isTestimonial && b.publicationConsent;
  const fallbackName = b.authorType === 'beneficiary' ? 'Someone we helped' : 'A supporter';
  const displayName = publicationConsent ? (b.displayName ?? fallbackName) : null;
  if (b.authorType === 'beneficiary' && isRealName(displayName, b.name)) {
    throw badRequest(REAL_NAME_MESSAGE, { displayName: 'Please do not use your real name here' });
  }
  const displayRelationship = publicationConsent ? (b.displayRelationship ?? null) : null;
  const relationshipConsent = publicationConsent && !!displayRelationship && b.relationshipConsent;

  // Store a one-way hash of the IP (enough to spot abuse, useless to identify a person).
  const ipHash = createHash('sha256').update(`${req.ip ?? ''}|${env.JWT_SECRET}`).digest('hex');

  await pool.query(
    `INSERT INTO feedback (type, name, email, phone, message, language, wants_reply, display_name,
                           display_relationship, publication_consent, relationship_consent, ip_hash, author_type, project_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [b.type, b.name ?? null, b.email ?? null, b.phone ?? null, b.message, b.language, b.wantsReply, displayName,
      displayRelationship, publicationConsent, relationshipConsent, ipHash, b.authorType, b.projectId ?? null],
  );
  // Step 10: the admin sees "new feedback" at once. No names or message text in the notification.
  await notifyAdmins({ type: 'feedback.received', data: { kind: b.type, authorType: b.authorType }, link: '/admin/feedback' });
  res.status(201).json({ data: { received: true } });
});

// ---------- Public: published testimonials ----------
export const testimonialsRouter = Router();

// Optional filters: ?author=beneficiary  and  ?project=<project slug>
testimonialsRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const lang = langSchema.catch('en').parse(req.query.lang);
  const params: unknown[] = [];
  const where = [`f.is_published = TRUE`, `f.type = 'testimonial'`];
  const author = z.enum(AUTHORS).safeParse(req.query.author);
  if (author.success) { params.push(author.data); where.push(`f.author_type = $${params.length}`); }
  const project = z.string().max(80).regex(SLUG_REGEX).safeParse(req.query.project);
  if (project.success) { params.push(project.data); where.push(`p.slug = $${params.length}`); }
  const w = where.join(' AND ');
  // Only these columns are selected. The email, name and phone are never read here,
  // so they cannot leak through this endpoint even by mistake.
  // A link to the project is shown only while that project is published.
  const FROM = `FROM feedback f LEFT JOIN projects p ON p.id = f.project_id AND p.status = 'published'`;
  const { rows } = await pool.query(
    `SELECT f.id, f.display_name AS "displayName",
            CASE WHEN f.relationship_consent THEN f.display_relationship END AS "displayRelationship",
            f.message, f.language, f.published_at AS "publishedAt", f.author_type AS "authorType",
            p.slug AS "projectSlug", p.title AS project_title
       ${FROM} WHERE ${w}
      ORDER BY f.published_at DESC, f.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: c } = await pool.query<{ total: number }>(`SELECT count(*)::int AS total ${FROM} WHERE ${w}`, params);
  const data = rows.map(({ project_title, ...r }) => ({ ...r, projectTitle: project_title ? pick(project_title, lang) : null }));
  res.json({ data, meta: pageMeta(page, limit, c[0]?.total ?? 0) });
});

// ---------- Admin: inbox and moderation ----------
export const feedbackAdminRouter = Router();
const idParam = z.coerce.number().int().positive();

const COLUMNS = `id, type, name, email, phone, message, language, wants_reply AS "wantsReply",
  display_name AS "displayName", display_relationship AS "displayRelationship",
  publication_consent AS "publicationConsent", relationship_consent AS "relationshipConsent",
  status, is_published AS "isPublished", published_at AS "publishedAt", admin_note AS "adminNote",
  created_at AS "createdAt", moderated_at AS "moderatedAt",
  author_type AS "authorType", project_id AS "projectId",
  (SELECT title->>'en' FROM projects WHERE projects.id = feedback.project_id) AS "projectTitle"`;

feedbackAdminRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  const type = z.enum(TYPES).safeParse(req.query.type);
  if (type.success) { params.push(type.data); where.push(`type = $${params.length}`); }
  const status = z.enum(STATUSES).safeParse(req.query.status);
  if (status.success) { params.push(status.data); where.push(`status = $${params.length}`); }
  const author = z.enum(AUTHORS).safeParse(req.query.author);
  if (author.success) { params.push(author.data); where.push(`author_type = $${params.length}`); }
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    params.push(`%${escapeLike(req.query.q.trim().slice(0, 100))}%`);
    where.push(`(message ILIKE $${params.length} OR name ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM feedback ${w} ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  const { rows: c } = await pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM feedback ${w}`, params);
  const { rows: pending } = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM feedback WHERE status = 'pending'");
  res.json({ data: rows, meta: { ...pageMeta(page, limit, c[0]?.total ?? 0), pending: pending[0]?.n ?? 0 } });
});

feedbackAdminRouter.get('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM feedback WHERE id = $1`, [id]);
  if (!rows[0]) throw notFound('Feedback');
  res.json({ data: rows[0] });
});

const patchBody = z.object({
  displayName: z.preprocess(emptyToUndefined, z.string().trim().max(60).nullable().optional()),
  displayRelationship: z.preprocess(emptyToUndefined, z.string().trim().max(80).nullable().optional()),
  adminNote: z.string().trim().max(2000).nullable().optional(),
  // The admin can correct who wrote it and which project it is about.
  authorType: z.enum(AUTHORS).optional(),
  projectId: z.number().int().positive().nullable().optional(),
});

feedbackAdminRouter.patch('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = patchBody.parse(req.body);
  const { rows: found } = await pool.query(
    'SELECT name, display_name, display_relationship, admin_note, author_type, project_id FROM feedback WHERE id = $1',
    [id],
  );
  const cur = found[0];
  if (!cur) throw notFound('Feedback');
  const next = {
    displayName: b.displayName === undefined ? cur.display_name : b.displayName,
    displayRelationship: b.displayRelationship === undefined ? cur.display_relationship : b.displayRelationship,
    adminNote: b.adminNote === undefined ? cur.admin_note : b.adminNote,
    authorType: (b.authorType ?? cur.author_type) as Author,
    projectId: b.projectId === undefined ? cur.project_id : b.projectId,
  };
  if (next.authorType === 'beneficiary' && isRealName(next.displayName, cur.name)) {
    throw badRequest(REAL_NAME_MESSAGE, { displayName: 'Do not use the real name' });
  }
  if (b.projectId) {
    const { rowCount } = await pool.query('SELECT 1 FROM projects WHERE id = $1', [b.projectId]);
    if (!rowCount) throw badRequest('That project was not found.', { projectId: 'Choose a project from the list' });
  }
  await pool.query(
    `UPDATE feedback SET display_name = $1, display_relationship = $2, admin_note = $3, author_type = $4, project_id = $5 WHERE id = $6`,
    [next.displayName, next.displayRelationship, next.adminNote, next.authorType, next.projectId, id],
  );
  await logAction(req.admin!.id, 'feedback.edited', 'feedback', id);
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM feedback WHERE id = $1`, [id]);
  res.json({ data: rows[0] });
});

// Each action changes status and publishing together, so the two can never disagree.
const actions: Record<string, string> = {
  approve: `status = 'approved'`,
  reject: `status = 'rejected', is_published = FALSE`,
  unpublish: `is_published = FALSE`,
  resolve: `status = 'resolved', is_published = FALSE`,
  archive: `status = 'archived', is_published = FALSE`,
};

const auditNames: Record<string, string> = {
  approve: 'approved',
  reject: 'rejected',
  unpublish: 'unpublished',
  resolve: 'resolved',
  archive: 'archived',
};

for (const [action, setSql] of Object.entries(actions)) {
  feedbackAdminRouter.post(`/:id/${action}`, async (req, res) => {
    const id = idParam.parse(req.params.id);
    const { rowCount } = await pool.query(
      `UPDATE feedback SET ${setSql}, moderated_at = now(), moderated_by = $2 WHERE id = $1`,
      [id, req.admin!.id],
    );
    if (!rowCount) throw notFound('Feedback');
    await logAction(req.admin!.id, `feedback.${auditNames[action]}`, 'feedback', id);
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM feedback WHERE id = $1`, [id]);
    res.json({ data: rows[0] });
  });
}

// Approve and publish a testimonial in one step. Only allowed with the person's consent.
feedbackAdminRouter.post('/:id/publish', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query<{ type: string; publication_consent: boolean; display_name: string | null; name: string | null; author_type: Author }>(
    'SELECT type, publication_consent, display_name, name, author_type FROM feedback WHERE id = $1',
    [id],
  );
  const row = rows[0];
  if (!row) throw notFound('Feedback');
  if (row.type !== 'testimonial') throw badRequest('Only testimonials can be published. Suggestions and complaints stay private.');
  if (!row.publication_consent) throw conflict('This person did not give permission to publish their message.');
  if (!row.display_name?.trim()) throw badRequest('Add a display name first (for example "A supporter from Kandy").');
  if (row.author_type === 'beneficiary' && isRealName(row.display_name, row.name)) throw badRequest(REAL_NAME_MESSAGE);
  await pool.query(
    `UPDATE feedback SET status = 'approved', is_published = TRUE, published_at = COALESCE(published_at, now()),
            moderated_at = now(), moderated_by = $2 WHERE id = $1`,
    [id, req.admin!.id],
  );
  await logAction(req.admin!.id, 'feedback.published', 'feedback', id);
  const { rows: out } = await pool.query(`SELECT ${COLUMNS} FROM feedback WHERE id = $1`, [id]);
  res.json({ data: out[0] });
});

// Privacy request: permanently delete someone's message.
feedbackAdminRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rowCount } = await pool.query('DELETE FROM feedback WHERE id = $1', [id]);
  if (!rowCount) throw notFound('Feedback');
  await logAction(req.admin!.id, 'feedback.deleted', 'feedback', id);
  res.json({ data: { ok: true } });
});
