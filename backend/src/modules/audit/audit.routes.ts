import { Router } from 'express';
import { pool } from '../../db/pool.js';
import { pageMeta, pageQuery } from '../../lib/pagination.js';

export const auditAdminRouter = Router();

auditAdminRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const { rows } = await pool.query(
    `SELECT a.id, a.action, a.entity_type AS "entityType", a.entity_id AS "entityId", a.meta,
            a.created_at AS "createdAt", ad.name AS "adminName"
       FROM audit_logs a LEFT JOIN admins ad ON ad.id = a.admin_id
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $1 OFFSET $2`,
    [limit, (page - 1) * limit],
  );
  const { rows: count } = await pool.query<{ total: number }>('SELECT count(*)::int AS total FROM audit_logs');
  res.json({ data: rows, meta: pageMeta(page, limit, count[0]?.total ?? 0) });
});
