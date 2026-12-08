import type { Queryable } from '../../db/pool.js';
import { pool } from '../../db/pool.js';

/** Record "who did what" so the founder can review changes later. */
export async function logAction(
  adminId: number | null,
  action: string,
  entityType?: string,
  entityId?: string | number,
  meta: Record<string, unknown> = {},
  db: Queryable = pool,
) {
  await db.query(
    'INSERT INTO audit_logs (admin_id, action, entity_type, entity_id, meta) VALUES ($1, $2, $3, $4, $5)',
    [adminId, action, entityType ?? null, entityId === undefined ? null : String(entityId), JSON.stringify(meta)],
  );
}
