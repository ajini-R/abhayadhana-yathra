import { Router } from 'express';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool, withTransaction } from '../../db/pool.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { cleanTranslated, langSchema, optionalText, pick, requiredText, type Lang } from '../../lib/i18n.js';
import { escapeLike, pageMeta, pageQuery } from '../../lib/pagination.js';
import { SLUG_REGEX, slugify } from '../../lib/slug.js';
import { logAction } from '../audit/audit.service.js';
import { notifyUsers, projectChanged } from '../realtime/notify.js';
import {
  mediaByIds,
  mediaForEntities,
  toAdminMedia,
  toPublicMedia,
  type MediaRow,
} from '../media/media.service.js';
import type { ContentConfig } from './content.config.js';

/**
 * Step 10: after saving content, tell the people who care.
 *  - A project changed → everyone looking at its public page refreshes it.
 *  - A news post linked to a project was just PUBLISHED → the project's volunteers get a message,
 *    and the project page refreshes (its "Updates" list grew).
 */
async function afterContentChange(entityType: ContentConfig['entityType'], id: number, becamePublished: boolean) {
  if (entityType === 'project') return projectChanged(id);
  if (entityType !== 'article' || !becamePublished) return;
  const { rows } = await pool.query<{ project_id: number | null; slug: string; title: unknown; p_title: unknown; p_slug: string; p_status: string }>(
    `SELECT a.project_id, a.slug, a.title, p.title AS p_title, p.slug AS p_slug, p.status AS p_status
       FROM articles a LEFT JOIN projects p ON p.id = a.project_id WHERE a.id = $1`,
    [id],
  );
  const a = rows[0];
  if (!a?.project_id || a.p_status !== 'published') return;
  const { rows: members } = await pool.query<{ user_id: number }>(
    `SELECT user_id FROM project_members WHERE project_id = $1 AND status = 'approved'`,
    [a.project_id],
  );
  await notifyUsers(members.map((m) => m.user_id), {
    type: 'project.update',
    data: { projectTitle: a.p_title, articleTitle: a.title, slug: a.p_slug },
    link: `/news/${a.slug}`,
  });
  await projectChanged(a.project_id);
}

type Row = Record<string, unknown>;
const STATUSES = ['draft', 'published', 'archived'] as const;
const idParam = z.coerce.number().int().positive();

/** Builds the validation rules for creating (or partially updating) one kind of content. */
function buildSchemas(cfg: ContentConfig) {
  const shape: Record<string, z.ZodTypeAny> = {
    slug: z.string().trim().max(80).regex(SLUG_REGEX, 'Use lowercase letters, numbers and dashes').optional(),
    status: z.enum(STATUSES).optional(),
    coverMediaId: z.number().int().positive().nullable().optional(),
    mediaIds: z.array(z.number().int().positive()).max(60).optional(),
  };
  for (const f of cfg.i18n) shape[f.key] = f.required ? requiredText(f.max) : optionalText(f.max).optional();
  for (const f of cfg.plain) shape[f.key] = f.schema;

  const createShape = { ...shape };
  // On create, plain fields without a sensible default are optional only if they have DB defaults.
  const create = z.object(createShape).partial({
    ...Object.fromEntries(cfg.plain.filter((f) => !['name', 'species'].includes(f.key)).map((f) => [f.key, true])),
  });
  const update = z.object(shape).partial();
  return { create, update };
}

/** The shape used by the public website: one language, no admin-only fields. */
function toPublic(cfg: ContentConfig, row: Row, lang: Lang, media: Map<number, MediaRow>, gallery?: MediaRow[]) {
  const out: Row = { id: row.id, slug: row.slug, publishedAt: row.published_at };
  for (const f of cfg.i18n) out[f.key] = pick(row[f.column], lang);
  for (const f of cfg.plain) out[f.key] = row[f.column];
  const cover = row.cover_media_id ? media.get(row.cover_media_id as number) : undefined;
  out.cover = cover ? toPublicMedia(cover, lang) : null;
  if (gallery) out.gallery = gallery.map((m) => toPublicMedia(m, lang));
  return out;
}

/** The shape used by the CMS: every language, status and dates. */
function toAdmin(cfg: ContentConfig, row: Row, media: Map<number, MediaRow>, gallery?: MediaRow[]) {
  const out: Row = {
    id: row.id,
    slug: row.slug,
    status: row.status,
    coverMediaId: row.cover_media_id,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  for (const f of cfg.i18n) out[f.key] = row[f.column];
  for (const f of cfg.plain) out[f.key] = row[f.column];
  const cover = row.cover_media_id ? media.get(row.cover_media_id as number) : undefined;
  out.cover = cover ? toAdminMedia(cover) : null;
  if (gallery) {
    out.mediaIds = gallery.map((m) => m.id);
    out.gallery = gallery.map(toAdminMedia);
  }
  return out;
}

async function coverMap(rows: Row[]) {
  const ids = rows.map((r) => r.cover_media_id as number | null).filter((v): v is number => !!v);
  return mediaByIds([...new Set(ids)]);
}

async function uniqueSlug(cfg: ContentConfig, base: string, db: Pick<PoolClient, 'query'>) {
  const { rows } = await db.query<{ slug: string }>(
    `SELECT slug FROM ${cfg.table} WHERE slug = $1 OR slug LIKE $2`,
    [base, `${escapeLike(base)}-%`],
  );
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
  throw badRequest('Could not create a unique slug.');
}

async function setGallery(cfg: ContentConfig, id: number, mediaIds: number[], db: Pick<PoolClient, 'query'>) {
  await db.query('DELETE FROM entity_media WHERE entity_type = $1 AND entity_id = $2', [cfg.entityType, id]);
  for (const [i, mediaId] of [...new Set(mediaIds)].entries()) {
    await db.query('INSERT INTO entity_media (entity_type, entity_id, media_id, sort_order) VALUES ($1, $2, $3, $4)', [
      cfg.entityType,
      id,
      mediaId,
      i,
    ]);
  }
}

export function createContentRouters(cfg: ContentConfig) {
  const { create, update } = buildSchemas(cfg);
  const publicRouter = Router();
  const adminRouter = Router();

  const filterSql = (query: Row, params: unknown[], where: string[]) => {
    for (const f of cfg.filters) {
      const v = query[f.param];
      if (typeof v === 'string' && f.values.includes(v)) {
        params.push(v);
        where.push(`${f.column} = $${params.length}`);
      }
    }
    const q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
    if (q) {
      params.push(`%${escapeLike(q)}%`);
      where.push(`(${cfg.searchColumns.map((c) => `${c}::text ILIKE $${params.length}`).join(' OR ')})`);
    }
  };

  // ---------- Public ----------
  publicRouter.get('/', async (req, res) => {
    const { page, limit } = pageQuery.parse(req.query);
    const lang = langSchema.catch('en').parse(req.query.lang);
    const params: unknown[] = [];
    const where = ["status = 'published'"];
    filterSql(req.query as Row, params, where);
    const w = where.join(' AND ');
    const { rows } = await pool.query<Row>(
      `SELECT * FROM ${cfg.table} WHERE ${w} ORDER BY ${cfg.publicOrder} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const { rows: c } = await pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM ${cfg.table} WHERE ${w}`, params);
    const media = await coverMap(rows);
    res.json({ data: rows.map((r) => toPublic(cfg, r, lang, media)), meta: pageMeta(page, limit, c[0]?.total ?? 0) });
  });

  publicRouter.get('/:slug', async (req, res) => {
    const lang = langSchema.catch('en').parse(req.query.lang);
    const slug = z.string().max(80).regex(SLUG_REGEX).catch('').parse(req.params.slug);
    const { rows } = await pool.query<Row>(`SELECT * FROM ${cfg.table} WHERE slug = $1 AND status = 'published'`, [slug]);
    const row = rows[0];
    if (!row) throw notFound(cfg.label);
    const media = await coverMap([row]);
    const gallery = (await mediaForEntities(cfg.entityType, [row.id as number])).get(row.id as number) ?? [];
    res.json({ data: toPublic(cfg, row, lang, media, gallery) });
  });

  // ---------- Admin ----------
  adminRouter.get('/', async (req, res) => {
    const { page, limit } = pageQuery.parse(req.query);
    const params: unknown[] = [];
    const where: string[] = [];
    const status = z.enum(STATUSES).safeParse(req.query.status);
    if (status.success) {
      params.push(status.data);
      where.push(`status = $${params.length}`);
    }
    filterSql(req.query as Row, params, where);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await pool.query<Row>(
      `SELECT * FROM ${cfg.table} ${w} ORDER BY updated_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const { rows: c } = await pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM ${cfg.table} ${w}`, params);
    const media = await coverMap(rows);
    res.json({ data: rows.map((r) => toAdmin(cfg, r, media)), meta: pageMeta(page, limit, c[0]?.total ?? 0) });
  });

  adminRouter.get('/:id', async (req, res) => {
    const id = idParam.parse(req.params.id);
    const { rows } = await pool.query<Row>(`SELECT * FROM ${cfg.table} WHERE id = $1`, [id]);
    const row = rows[0];
    if (!row) throw notFound(cfg.label);
    const media = await coverMap([row]);
    const gallery = (await mediaForEntities(cfg.entityType, [id])).get(id) ?? [];
    res.json({ data: toAdmin(cfg, row, media, gallery) });
  });

  adminRouter.post('/', async (req, res) => {
    const body = create.parse(req.body) as Row;
    const status = (body.status as string | undefined) ?? 'draft';
    const id = await withTransaction(async (db) => {
      const base = (body.slug as string | undefined) ?? slugify(cfg.slugFrom(body));
      if (!base) throw badRequest('Could not make a slug. Add an English title or name.');
      const slug = body.slug ? base : await uniqueSlug(cfg, base, db);

      const cols = ['slug', 'status', 'published_at', 'cover_media_id'];
      const vals: unknown[] = [slug, status, status === 'published' ? new Date() : null, body.coverMediaId ?? null];
      for (const f of cfg.i18n) {
        cols.push(f.column);
        vals.push(JSON.stringify(cleanTranslated(body[f.key] as never)));
      }
      for (const f of cfg.plain) {
        if (body[f.key] !== undefined) {
          cols.push(f.column);
          vals.push(body[f.key]);
        }
      }
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO ${cfg.table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        vals,
      );
      const newId = rows[0]!.id;
      if (body.mediaIds) await setGallery(cfg, newId, body.mediaIds as number[], db);
      await logAction(req.admin!.id, `${cfg.entityType}.created`, cfg.entityType, newId, { slug }, db);
      return newId;
    });
    await afterContentChange(cfg.entityType, id, status === 'published');
    const { rows } = await pool.query<Row>(`SELECT * FROM ${cfg.table} WHERE id = $1`, [id]);
    res.status(201).json({ data: toAdmin(cfg, rows[0]!, await coverMap(rows)) });
  });

  adminRouter.patch('/:id', async (req, res) => {
    const id = idParam.parse(req.params.id);
    const body = update.parse(req.body) as Row;
    const becamePublished = await withTransaction(async (db) => {
      const { rows } = await db.query<Row>(`SELECT * FROM ${cfg.table} WHERE id = $1 FOR UPDATE`, [id]);
      const current = rows[0];
      if (!current) throw notFound(cfg.label);

      const sets: string[] = [];
      const vals: unknown[] = [];
      const add = (column: string, value: unknown) => {
        vals.push(value);
        sets.push(`${column} = $${vals.length}`);
      };
      if (body.slug !== undefined) add('slug', body.slug);
      if (body.coverMediaId !== undefined) add('cover_media_id', body.coverMediaId);
      for (const f of cfg.i18n) if (body[f.key] !== undefined) add(f.column, JSON.stringify(cleanTranslated(body[f.key] as never)));
      for (const f of cfg.plain) if (body[f.key] !== undefined) add(f.column, body[f.key]);
      if (body.status !== undefined) {
        add('status', body.status);
        if (body.status === 'published' && !current.published_at) add('published_at', new Date());
      }
      if (sets.length) {
        vals.push(id);
        await db.query(`UPDATE ${cfg.table} SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
      }
      if (body.mediaIds) await setGallery(cfg, id, body.mediaIds as number[], db);
      await logAction(req.admin!.id, `${cfg.entityType}.updated`, cfg.entityType, id, { fields: Object.keys(body) }, db);
      return body.status === 'published' && current.status !== 'published';
    });
    await afterContentChange(cfg.entityType, id, becamePublished);
    const { rows } = await pool.query<Row>(`SELECT * FROM ${cfg.table} WHERE id = $1`, [id]);
    const gallery = (await mediaForEntities(cfg.entityType, [id])).get(id) ?? [];
    res.json({ data: toAdmin(cfg, rows[0]!, await coverMap(rows), gallery) });
  });

  // One-click status changes used by the CMS buttons.
  for (const [action, status] of [['publish', 'published'], ['unpublish', 'draft'], ['archive', 'archived']] as const) {
    adminRouter.post(`/:id/${action}`, async (req, res) => {
      const id = idParam.parse(req.params.id);
      const { rows: before } = await pool.query<{ status: string }>(`SELECT status FROM ${cfg.table} WHERE id = $1`, [id]);
      const { rowCount } = await pool.query(
        `UPDATE ${cfg.table} SET status = $1::content_status,
                published_at = CASE WHEN $1::text = 'published' THEN COALESCE(published_at, now()) ELSE published_at END
          WHERE id = $2`,
        [status, id],
      );
      if (!rowCount) throw notFound(cfg.label);
      await logAction(req.admin!.id, `${cfg.entityType}.${action}`, cfg.entityType, id);
      await afterContentChange(cfg.entityType, id, status === 'published' && before[0]?.status !== 'published');
      const { rows } = await pool.query<Row>(`SELECT * FROM ${cfg.table} WHERE id = $1`, [id]);
      res.json({ data: toAdmin(cfg, rows[0]!, await coverMap(rows)) });
    });
  }

  return { publicRouter, adminRouter };
}
