import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { optionalText, pick } from '../../lib/i18n.js';
import { pageMeta, pageQuery } from '../../lib/pagination.js';
import { langSchema } from '../../lib/i18n.js';
import { logAction } from '../audit/audit.service.js';
import {
  createImage,
  createVideo,
  removeMedia,
  toAdminMedia,
  toPublicMedia,
  type MediaRow,
} from './media.service.js';

// ---------- Public: the Gallery page ----------
export const galleryRouter = Router();

galleryRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const lang = langSchema.catch('en').parse(req.query.lang);
  const { rows } = await pool.query<MediaRow>(
    'SELECT * FROM media WHERE in_gallery = TRUE ORDER BY id DESC LIMIT $1 OFFSET $2',
    [limit, (page - 1) * limit],
  );
  const { rows: c } = await pool.query<{ total: number }>('SELECT count(*)::int AS total FROM media WHERE in_gallery = TRUE');
  res.json({ data: rows.map((r) => toPublicMedia(r, lang)), meta: pageMeta(page, limit, c[0]?.total ?? 0) });
});

// ---------- Admin: media library ----------
export const mediaAdminRouter = Router();

// Files are kept in memory only long enough to be checked and resized. Maximum 5 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

const textFields = z.object({
  altEn: z.string().trim().max(300).optional(),
  altSi: z.string().trim().max(300).optional(),
  altTa: z.string().trim().max(300).optional(),
  captionEn: z.string().trim().max(500).optional(),
  captionSi: z.string().trim().max(500).optional(),
  captionTa: z.string().trim().max(500).optional(),
  inGallery: z.enum(['true', 'false']).optional(),
});

mediaAdminRouter.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Choose an image file to upload.');
  const f = textFields.parse(req.body);
  const row = await createImage({
    file: req.file.buffer,
    alt: { en: f.altEn, si: f.altSi, ta: f.altTa },
    caption: { en: f.captionEn, si: f.captionSi, ta: f.captionTa },
    inGallery: f.inGallery === 'true',
    adminId: req.admin!.id,
  });
  await logAction(req.admin!.id, 'media.uploaded', 'media', row.id);
  res.status(201).json({ data: toAdminMedia(row) });
});

const videoBody = z.object({
  url: z.string().trim().min(1).max(500),
  caption: optionalText(500).optional(),
  inGallery: z.boolean().default(true),
});

mediaAdminRouter.post('/video', async (req, res) => {
  const b = videoBody.parse(req.body);
  const row = await createVideo({ url: b.url, caption: b.caption ?? {}, inGallery: b.inGallery, adminId: req.admin!.id });
  await logAction(req.admin!.id, 'media.video_added', 'media', row.id);
  res.status(201).json({ data: toAdminMedia(row) });
});

mediaAdminRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const { rows } = await pool.query<MediaRow>('SELECT * FROM media ORDER BY id DESC LIMIT $1 OFFSET $2', [
    limit,
    (page - 1) * limit,
  ]);
  const { rows: c } = await pool.query<{ total: number }>('SELECT count(*)::int AS total FROM media');
  res.json({ data: rows.map(toAdminMedia), meta: pageMeta(page, limit, c[0]?.total ?? 0) });
});

const patchBody = z.object({
  altText: optionalText(300).optional(),
  caption: optionalText(500).optional(),
  inGallery: z.boolean().optional(),
});

mediaAdminRouter.patch('/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const b = patchBody.parse(req.body);
  const { rows: found } = await pool.query<MediaRow>('SELECT * FROM media WHERE id = $1', [id]);
  const current = found[0];
  if (!current) throw notFound('Media');
  const alt = b.altText ?? current.alt_text;
  if (current.kind === 'image' && !pick(alt, 'en') && !Object.values(alt).some(Boolean)) {
    throw badRequest('Alt text is required for images.');
  }
  const { rows } = await pool.query<MediaRow>(
    'UPDATE media SET alt_text = $1, caption = $2, in_gallery = $3 WHERE id = $4 RETURNING *',
    [JSON.stringify(b.altText ?? current.alt_text), JSON.stringify(b.caption ?? current.caption), b.inGallery ?? current.in_gallery, id],
  );
  await logAction(req.admin!.id, 'media.updated', 'media', id);
  res.json({ data: toAdminMedia(rows[0]!) });
});

mediaAdminRouter.delete('/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const { rows } = await pool.query<MediaRow>('SELECT * FROM media WHERE id = $1', [id]);
  const row = rows[0];
  if (!row) throw notFound('Media');
  // Refuse to delete a photo that a page still uses.
  const used = await pool.query(
    `SELECT 1 FROM entity_media WHERE media_id = $1
     UNION ALL SELECT 1 FROM projects WHERE cover_media_id = $1
     UNION ALL SELECT 1 FROM future_plans WHERE cover_media_id = $1
     UNION ALL SELECT 1 FROM articles WHERE cover_media_id = $1
     UNION ALL SELECT 1 FROM animals WHERE cover_media_id = $1 LIMIT 1`,
    [id],
  );
  if (used.rowCount) throw conflict('This file is still used by a page. Remove it from the page first.');
  await pool.query('DELETE FROM media WHERE id = $1', [id]);
  await removeMedia(row);
  await logAction(req.admin!.id, 'media.deleted', 'media', id);
  res.json({ data: { ok: true } });
});
