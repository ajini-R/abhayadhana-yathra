import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import { cleanTranslated, langSchema, pick, requiredText } from '../../lib/i18n.js';
import { logAction } from '../audit/audit.service.js';

type Row = { id: number; label: Record<string, string>; value: number; suffix: string; sort_order: number; is_visible: boolean };

export const impactPublicRouter = Router();
impactPublicRouter.get('/', async (req, res) => {
  const lang = langSchema.catch('en').parse(req.query.lang);
  const { rows } = await pool.query<Row>('SELECT * FROM impact_stats WHERE is_visible = TRUE ORDER BY sort_order, id');
  res.json({ data: rows.map((r) => ({ id: r.id, label: pick(r.label, lang), value: r.value, suffix: r.suffix })) });
});

export const impactAdminRouter = Router();
const idParam = z.coerce.number().int().positive();
const body = z.object({
  label: requiredText(120),
  value: z.number().int().min(0).max(1_000_000_000),
  suffix: z.string().trim().max(10).default(''),
  sortOrder: z.number().int().min(-10000).max(10000).default(0),
  isVisible: z.boolean().default(true),
});
const toAdmin = (r: Row) => ({ id: r.id, label: r.label, value: r.value, suffix: r.suffix, sortOrder: r.sort_order, isVisible: r.is_visible });

impactAdminRouter.get('/', async (_req, res) => {
  const { rows } = await pool.query<Row>('SELECT * FROM impact_stats ORDER BY sort_order, id');
  res.json({ data: rows.map(toAdmin) });
});

impactAdminRouter.post('/', async (req, res) => {
  const b = body.parse(req.body);
  const { rows } = await pool.query<Row>(
    'INSERT INTO impact_stats (label, value, suffix, sort_order, is_visible) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [JSON.stringify(cleanTranslated(b.label)), b.value, b.suffix, b.sortOrder, b.isVisible],
  );
  await logAction(req.admin!.id, 'impact.created', 'impact', rows[0]!.id);
  res.status(201).json({ data: toAdmin(rows[0]!) });
});

impactAdminRouter.patch('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const b = body.partial().parse(req.body);
  const { rows: found } = await pool.query<Row>('SELECT * FROM impact_stats WHERE id = $1', [id]);
  const cur = found[0];
  if (!cur) throw notFound('Impact number');
  const { rows } = await pool.query<Row>(
    'UPDATE impact_stats SET label=$1, value=$2, suffix=$3, sort_order=$4, is_visible=$5 WHERE id=$6 RETURNING *',
    [
      JSON.stringify(b.label ? cleanTranslated(b.label) : cur.label),
      b.value ?? cur.value,
      b.suffix ?? cur.suffix,
      b.sortOrder ?? cur.sort_order,
      b.isVisible ?? cur.is_visible,
      id,
    ],
  );
  await logAction(req.admin!.id, 'impact.updated', 'impact', id);
  res.json({ data: toAdmin(rows[0]!) });
});

impactAdminRouter.delete('/:id', async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rowCount } = await pool.query('DELETE FROM impact_stats WHERE id = $1', [id]);
  if (!rowCount) throw notFound('Impact number');
  await logAction(req.admin!.id, 'impact.deleted', 'impact', id);
  res.json({ data: { ok: true } });
});
