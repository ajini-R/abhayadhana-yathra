import pg from 'pg';
import { env } from '../config/env.js';

// PostgreSQL returns BIGINT as text by default (to avoid precision loss).
// Our ids and counts are far below 2^53, so we convert them to JavaScript numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));
// DATE columns (no time) stay as plain text like "2026-12-31", avoiding time-zone surprises.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

// A pool keeps a few connections open and reuses them for every request.
export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
});

export type Queryable = Pick<pg.Pool, 'query'>;

/** Run several queries as ONE all-or-nothing unit. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
