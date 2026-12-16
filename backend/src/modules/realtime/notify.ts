import { pool } from '../../db/pool.js';
import { logger } from '../../lib/logger.js';
import { getIo } from './realtime.js';

/**
 * Step 10: create notifications and send them live.
 *
 * Two steps for every message:
 *   1. SAVE it in the notifications table (so it is still there after signing in later), then
 *   2. SEND it live to the person's room, for any tab they have open right now.
 *
 * A notification must never break the real action. If saving or sending fails, we write it
 * to the log and carry on: the volunteer is still approved even if their message failed.
 */

export type NotificationType =
  | 'volunteer.applied' | 'feedback.received' | 'project.join_requested' | 'finance.treasurer_record'
  | 'volunteer.approved' | 'volunteer.position' | 'project.join_decided' | 'project.role_changed' | 'project.update';

export interface NewNotification {
  type: NotificationType;
  data?: Record<string, unknown>;
  link?: string;
}

export async function notifyUsers(userIds: number[], n: NewNotification) {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return;
  try {
    // One INSERT for everybody: unnest() turns the array into rows.
    const { rows } = await pool.query(
      `INSERT INTO notifications (user_id, type, data, link)
       SELECT u, $2, $3::jsonb, $4 FROM unnest($1::bigint[]) AS u
       RETURNING id, user_id AS "userId", type, data, link, read_at AS "readAt", created_at AS "createdAt"`,
      [ids, n.type, JSON.stringify(n.data ?? {}), n.link ?? null],
    );
    const io = getIo();
    if (io) for (const row of rows) io.to(`user:${row.userId}`).emit('notification', row);
  } catch (err) {
    logger.error({ err, type: n.type }, 'Could not create a notification');
  }
}

/** Every active admin. */
export async function notifyAdmins(n: NewNotification) {
  try {
    const { rows } = await pool.query<{ id: number }>(`SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE`);
    await notifyUsers(rows.map((r) => r.id), n);
  } catch (err) {
    logger.error({ err, type: n.type }, 'Could not notify the admins');
  }
}

/**
 * Tell everyone looking at a PUBLIC project page that it changed.
 * Only the slug is sent. The page then asks the normal public API again, so this message
 * can never leak anything the public API would not show.
 */
export async function projectChanged(projectId: number) {
  const io = getIo();
  if (!io) return;
  try {
    const { rows } = await pool.query<{ slug: string }>(`SELECT slug FROM projects WHERE id = $1 AND status = 'published'`, [projectId]);
    if (rows[0]) io.to(`project:${rows[0].slug}`).emit('project:changed', { slug: rows[0].slug });
  } catch (err) {
    logger.error({ err, projectId }, 'Could not send a project update');
  }
}

/** Every project in which a volunteer is an approved member (for example after they change their photo consent). */
export async function volunteerProjectsChanged(userId: number) {
  const { rows } = await pool.query<{ project_id: number }>(
    `SELECT project_id FROM project_members WHERE user_id = $1 AND status = 'approved'`,
    [userId],
  );
  for (const r of rows) await projectChanged(r.project_id);
}
