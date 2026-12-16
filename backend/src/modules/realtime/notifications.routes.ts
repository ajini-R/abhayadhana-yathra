import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import { requireSignedIn } from '../../middleware/auth.js';

/**
 * Step 10: my notifications   /api/notifications
 * For any signed-in, approved person (admin or volunteer). Everyone sees ONLY their own:
 * every query has "WHERE user_id = <me>".
 */
export const notificationsRouter = Router();
notificationsRouter.use(requireSignedIn as RequestHandler);

const COLUMNS = `id, type, data, link, read_at AS "readAt", created_at AS "createdAt"`;

notificationsRouter.get('/', async (req, res) => {
  const limit = z.coerce.number().int().min(1).max(50).catch(20).parse(req.query.limit);
  const me = req.user!.id;
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`, [me, limit]);
  const { rows: c } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [me]);
  res.json({ data: rows, meta: { unread: c[0]!.n, role: req.user!.role } });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user!.id]);
  res.json({ data: { ok: true } });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  // "AND user_id = me": nobody can mark someone else's message, even by guessing an id.
  const { rowCount } = await pool.query(
    'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2',
    [id, req.user!.id],
  );
  if (!rowCount) throw notFound('Notification');
  res.json({ data: { ok: true } });
});
