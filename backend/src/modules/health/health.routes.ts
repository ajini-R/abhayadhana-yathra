import { Router } from 'express';
import { pool } from '../../db/pool.js';

export const healthRouter = Router();

// Used by uptime monitors and by deployment scripts to confirm the site is alive.
healthRouter.get('/', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'up', time: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'error', database: 'down', time: new Date().toISOString() });
  }
});
