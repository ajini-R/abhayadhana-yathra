import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../db/pool.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { langSchema, pick } from '../../lib/i18n.js';
import { SLUG_REGEX } from '../../lib/slug.js';
import { logAction } from '../audit/audit.service.js';
import { notifyAdmins, notifyUsers, projectChanged } from '../realtime/notify.js';
import { mediaByIds, toPublicMedia } from '../media/media.service.js';
import { photoPath } from '../volunteer/volunteerPhoto.js';

/**
 * Step 6: volunteers in projects.
 *
 * project_members is a "junction table": each row links ONE volunteer to ONE project,
 * with their role in that project and whether the admin approved them.
 */
export const PROJECT_ROLES = ['member', 'coordinator', 'secretary', 'treasurer'] as const;
type ProjectRole = (typeof PROJECT_ROLES)[number];
const ROLE_LABEL: Record<ProjectRole, string> = { member: 'Member', coordinator: 'Coordinator', secretary: 'Secretary', treasurer: 'Treasurer' };
// Office holders first, then members; used in ORDER BY (fixed text, never from a visitor).
const ROLE_ORDER = `CASE pm.project_role WHEN 'coordinator' THEN 1 WHEN 'secretary' THEN 2 WHEN 'treasurer' THEN 3 ELSE 4 END`;

const idParam = z.coerce.number().int().positive();
const slugParam = z.string().max(80).regex(SLUG_REGEX).catch('');

/** A volunteer who can appear on a team: approved account, still active. */
const ACTIVE_VOLUNTEER = `u.role = 'volunteer' AND u.status = 'approved' AND u.is_active = TRUE`;

// =====================================================================
// Public: team and updates of one project   /api/projects/:slug/team, /api/projects/:slug/updates
// =====================================================================
export const projectExtrasPublicRouter = Router();

async function publishedProject(slug: string) {
  const { rows } = await pool.query<{ id: number; volunteers_needed: number | null }>(
    `SELECT id, volunteers_needed FROM projects WHERE slug = $1 AND status = 'published'`,
    [slugParam.parse(slug)],
  );
  if (!rows[0]) throw notFound('Project');
  return rows[0];
}

projectExtrasPublicRouter.get('/:slug/team', async (req, res) => {
  const project = await publishedProject(req.params.slug);
  // Only approved members of this project. Name and photo are PUBLIC only for those who gave consent;
  // everyone else is counted but never named. Email, phone and the private message are never selected here.
  const { rows } = await pool.query<{ id: number; name: string; role: ProjectRole; consent: boolean; has_photo: boolean }>(
    `SELECT u.id, u.name, pm.project_role AS role, vp.photo_public_consent AS consent, (vp.photo_key IS NOT NULL) AS has_photo
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       JOIN volunteer_profiles vp ON vp.user_id = u.id
      WHERE pm.project_id = $1 AND pm.status = 'approved' AND ${ACTIVE_VOLUNTEER}
      ORDER BY ${ROLE_ORDER}, u.name`,
    [project.id],
  );
  const shown = rows.filter((r) => r.consent && r.has_photo);
  res.json({
    data: {
      members: shown.map((r) => ({ id: r.id, name: r.name, role: r.role, photoUrl: `/api/volunteer-photos/${r.id}` })),
      othersCount: rows.length - shown.length,
      joinedCount: rows.length,
      volunteersNeeded: project.volunteers_needed,
    },
  });
});

projectExtrasPublicRouter.get('/:slug/updates', async (req, res) => {
  const lang = langSchema.catch('en').parse(req.query.lang);
  const project = await publishedProject(req.params.slug);
  const { rows } = await pool.query<{ id: number; slug: string; title: unknown; excerpt: unknown; published_at: string; cover_media_id: number | null }>(
    `SELECT id, slug, title, excerpt, published_at, cover_media_id FROM articles
      WHERE project_id = $1 AND status = 'published' ORDER BY published_at DESC, id DESC LIMIT 20`,
    [project.id],
  );
  const covers = await mediaByIds(rows.map((r) => r.cover_media_id).filter((v): v is number => !!v));
  res.json({
    data: rows.map((r) => {
      const cover = r.cover_media_id ? covers.get(r.cover_media_id) : undefined;
      return {
        id: r.id, slug: r.slug, title: pick(r.title, lang), excerpt: pick(r.excerpt, lang),
        publishedAt: r.published_at, cover: cover ? toPublicMedia(cover, lang) : null,
      };
    }),
  });
});

// =====================================================================
// Public: a volunteer's photo, ONLY if they gave consent   /api/volunteer-photos/:userId
// =====================================================================
export const volunteerPhotoPublicRouter = Router();

volunteerPhotoPublicRouter.get('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rows } = await pool.query<{ photo_key: string }>(
    `SELECT vp.photo_key FROM volunteer_profiles vp JOIN users u ON u.id = vp.user_id
      WHERE u.id = $1 AND ${ACTIVE_VOLUNTEER} AND vp.photo_public_consent = TRUE AND vp.photo_key IS NOT NULL`,
    [id],
  );
  // The same answer for "no such person" and "no consent", so nothing is revealed.
  if (!rows[0]) throw notFound('Photo');
  // Short cache: if they take back consent, the photo stops showing within a minute.
  res.set('Cache-Control', 'public, max-age=60');
  res.set('X-Robots-Tag', 'noindex');
  res.type('image/webp');
  res.sendFile(photoPath(rows[0].photo_key));
});

// =====================================================================
// Approved volunteer: see open projects, ask to join, leave   /api/volunteer/projects
// =====================================================================
export const volunteerProjectsRouter = Router();

volunteerProjectsRouter.get('/', async (req, res) => {
  const lang = langSchema.catch('en').parse(req.query.lang);
  // Published projects that are planned or happening now, plus any project I already belong to.
  const { rows } = await pool.query(
    `SELECT p.id, p.slug, p.title, p.progress_status AS "progressStatus", p.start_date AS "startDate", p.end_date AS "endDate",
            p.volunteers_needed AS "volunteersNeeded",
            (SELECT count(*)::int FROM project_members x WHERE x.project_id = p.id AND x.status = 'approved') AS "joinedCount",
            me.status AS "myStatus", me.project_role AS "myRole"
       FROM projects p
       LEFT JOIN project_members me ON me.project_id = p.id AND me.user_id = $1
      WHERE p.status = 'published' AND (p.progress_status <> 'completed' OR me.user_id IS NOT NULL)
      ORDER BY (me.status = 'approved') DESC NULLS LAST, p.progress_status DESC, p.start_date ASC NULLS LAST, p.id DESC`,
    [req.user!.id],
  );
  res.json({ data: rows.map((r) => ({ ...r, title: pick(r.title, lang) })) });
});

const joinBody = z.object({ message: z.string().trim().max(500).optional() });

volunteerProjectsRouter.post('/:id/join', async (req, res) => {
  const projectId = idParam.parse(req.params.id);
  const { message } = joinBody.parse(req.body ?? {});
  const userId = req.user!.id;
  const { rows: p } = await pool.query<{ progress_status: string }>(
    `SELECT progress_status FROM projects WHERE id = $1 AND status = 'published'`,
    [projectId],
  );
  if (!p[0]) throw notFound('Project');
  if (p[0].progress_status === 'completed') throw badRequest('This project is finished, so it is not taking new volunteers.');
  const { rows: existing } = await pool.query<{ status: string }>(
    'SELECT status FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, userId],
  );
  if (existing[0]?.status === 'approved') throw conflict('You are already in this project.');
  if (existing[0]?.status === 'requested') throw conflict('You already asked to join. Please wait for the reply.');
  if (existing[0]?.status === 'rejected') throw conflict('The team could not add you to this project. Please contact us if you have questions.');
  // Status and role are set here on purpose, never taken from the browser.
  await pool.query(
    `INSERT INTO project_members (project_id, user_id, status, project_role, message) VALUES ($1, $2, 'requested', 'member', $3)`,
    [projectId, userId, message ?? ''],
  );
  await logAction(userId, 'project.join_requested', 'project', projectId);
  const { rows: t } = await pool.query<{ title: string }>(`SELECT title->>'en' AS title FROM projects WHERE id = $1`, [projectId]);
  await notifyAdmins({ type: 'project.join_requested', data: { name: req.user!.name, projectTitle: t[0]?.title ?? '' }, link: `/admin/projects/${projectId}` });
  res.status(201).json({ data: { status: 'requested' } });
});

// Cancel my request, or leave the project.
volunteerProjectsRouter.delete('/:id/join', async (req, res) => {
  const projectId = idParam.parse(req.params.id);
  const userId = req.user!.id;
  // A rejected request stays, so the same person cannot simply ask again and again.
  const { rowCount } = await pool.query(
    `DELETE FROM project_members WHERE project_id = $1 AND user_id = $2 AND status IN ('requested', 'approved')`,
    [projectId, userId],
  );
  if (!rowCount) throw notFound('Membership');
  await logAction(userId, 'project.left', 'project', projectId);
  await projectChanged(projectId); // the public team list changed
  res.json({ data: { ok: true } });
});

// =====================================================================
// Admin: manage each project's team   /api/admin/projects/...
// Mounted BEFORE the generic projects router, so "/member-requests" is not read as an id.
// =====================================================================
export const projectMembersAdminRouter = Router();

const MEMBER_COLUMNS = `pm.project_id AS "projectId", u.id AS "userId", u.name, u.email, vp.phone, vp.city,
  (vp.photo_key IS NOT NULL) AS "hasPhoto", vp.photo_public_consent AS "photoConsent",
  pm.project_role AS "role", pm.status, pm.message, pm.requested_at AS "requestedAt", pm.decided_at AS "decidedAt"`;
const MEMBER_FROM = `FROM project_members pm JOIN users u ON u.id = pm.user_id JOIN volunteer_profiles vp ON vp.user_id = u.id`;

// Every waiting request, across all projects (for the dashboard).
projectMembersAdminRouter.get('/member-requests', async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT ${MEMBER_COLUMNS}, p.title->>'en' AS "projectTitle"
       ${MEMBER_FROM} JOIN projects p ON p.id = pm.project_id
      WHERE pm.status = 'requested' ORDER BY pm.requested_at ASC LIMIT 50`,
  );
  const { rows: c } = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM project_members WHERE status = 'requested'`);
  res.json({ data: rows, meta: { pending: c[0]?.n ?? 0 } });
});

async function memberRow(projectId: number, userId: number) {
  const { rows } = await pool.query(`SELECT ${MEMBER_COLUMNS} ${MEMBER_FROM} WHERE pm.project_id = $1 AND pm.user_id = $2`, [projectId, userId]);
  if (!rows[0]) throw notFound('Team member');
  return rows[0];
}

async function projectExists(id: number) {
  const { rowCount } = await pool.query('SELECT 1 FROM projects WHERE id = $1', [id]);
  if (!rowCount) throw notFound('Project');
}

projectMembersAdminRouter.get('/:id/members', async (req, res) => {
  const projectId = idParam.parse(req.params.id);
  await projectExists(projectId);
  const { rows } = await pool.query(
    `SELECT ${MEMBER_COLUMNS} ${MEMBER_FROM} WHERE pm.project_id = $1
      ORDER BY (pm.status = 'requested') DESC, (pm.status = 'approved') DESC, ${ROLE_ORDER}, u.name`,
    [projectId],
  );
  res.json({ data: rows });
});

/** Turn the database's "unique" rule into a sentence the admin can act on. */
async function explainTakenRole(err: unknown, projectId: number, role: ProjectRole): Promise<never> {
  if ((err as { code?: string }).code === '23505') {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT u.name FROM project_members pm JOIN users u ON u.id = pm.user_id
        WHERE pm.project_id = $1 AND pm.project_role = $2 AND pm.status = 'approved'`,
      [projectId, role],
    );
    throw conflict(`${rows[0]?.name ?? 'Someone'} is already the ${ROLE_LABEL[role]} of this project. Change their role first.`);
  }
  throw err;
}

/**
 * A message to one volunteer about one project. The title is stored in ALL languages,
 * so their screen can show it in the language they use.
 */
async function tellMember(projectId: number, userId: number, type: 'project.join_decided' | 'project.role_changed', extra: Record<string, unknown>) {
  const { rows } = await pool.query<{ slug: string; title: unknown }>('SELECT slug, title FROM projects WHERE id = $1', [projectId]);
  if (!rows[0]) return;
  await notifyUsers([userId], { type, data: { ...extra, projectTitle: rows[0].title, slug: rows[0].slug }, link: `/projects/${rows[0].slug}` });
}

// Add an approved volunteer to the team directly (for example someone who asked in person).
const addBody = z.object({ userId: z.number().int().positive(), role: z.enum(PROJECT_ROLES).default('member') });

projectMembersAdminRouter.post('/:id/members', async (req, res) => {
  const projectId = idParam.parse(req.params.id);
  const { userId, role } = addBody.parse(req.body);
  await projectExists(projectId);
  const { rowCount } = await pool.query(`SELECT 1 FROM users u WHERE u.id = $1 AND ${ACTIVE_VOLUNTEER}`, [userId]);
  if (!rowCount) throw badRequest('Only approved volunteers can join a project.');
  try {
    await pool.query(
      `INSERT INTO project_members (project_id, user_id, project_role, status, decided_at, decided_by)
       VALUES ($1, $2, $3, 'approved', now(), $4)
       ON CONFLICT (project_id, user_id) DO UPDATE
         SET project_role = EXCLUDED.project_role, status = 'approved', decided_at = now(), decided_by = EXCLUDED.decided_by`,
      [projectId, userId, role, req.admin!.id],
    );
  } catch (err) {
    await explainTakenRole(err, projectId, role);
  }
  await logAction(req.admin!.id, 'project.member_added', 'project', projectId, { userId, role });
  await tellMember(projectId, userId, 'project.join_decided', { status: 'approved', role });
  await projectChanged(projectId);
  res.status(201).json({ data: await memberRow(projectId, userId) });
});

const patchBody = z.object({ status: z.enum(['approved', 'rejected']).optional(), role: z.enum(PROJECT_ROLES).optional() })
  .refine((b) => b.status !== undefined || b.role !== undefined, 'Nothing to change.');

projectMembersAdminRouter.patch('/:id/members/:userId', async (req, res) => {
  const projectId = idParam.parse(req.params.id);
  const userId = idParam.parse(req.params.userId);
  const b = patchBody.parse(req.body);
  const current = (await memberRow(projectId, userId)) as { role: ProjectRole; status: string };
  const status = b.status ?? current.status;
  // A rejected request cannot hold a role, so it goes back to "member".
  const role: ProjectRole = status === 'rejected' ? 'member' : (b.role ?? current.role);
  if (b.role && b.role !== 'member' && status !== 'approved') throw badRequest('Approve this person before giving them a role.');
  try {
    await withTransaction(async (db) => {
      await db.query(
        `UPDATE project_members SET status = $3, project_role = $4,
           decided_at = CASE WHEN $3::membership_status <> status THEN now() ELSE decided_at END,
           decided_by = CASE WHEN $3::membership_status <> status THEN $5 ELSE decided_by END
         WHERE project_id = $1 AND user_id = $2`,
        [projectId, userId, status, role, req.admin!.id],
      );
      await logAction(req.admin!.id, 'project.member_changed', 'project', projectId, { userId, status, role }, db);
    });
  } catch (err) {
    await explainTakenRole(err, projectId, role);
  }
  // Step 10: tell the volunteer what was decided (in their own language, on their screen).
  if (status !== current.status) await tellMember(projectId, userId, 'project.join_decided', { status, role });
  else if (role !== current.role && status === 'approved') await tellMember(projectId, userId, 'project.role_changed', { role });
  await projectChanged(projectId);
  res.json({ data: await memberRow(projectId, userId) });
});

projectMembersAdminRouter.delete('/:id/members/:userId', async (req, res) => {
  const projectId = idParam.parse(req.params.id);
  const userId = idParam.parse(req.params.userId);
  const { rowCount } = await pool.query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [projectId, userId]);
  if (!rowCount) throw notFound('Team member');
  await logAction(req.admin!.id, 'project.member_removed', 'project', projectId, { userId });
  await projectChanged(projectId);
  res.json({ data: { ok: true } });
});
