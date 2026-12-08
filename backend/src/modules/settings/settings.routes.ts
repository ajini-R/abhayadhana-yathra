import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { cleanTranslated, langSchema, optionalText, pick, type Translated } from '../../lib/i18n.js';
import { logAction } from '../audit/audit.service.js';

// Empty text boxes in the CMS arrive as "" and are stored as null (meaning "not set").
const nullable = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable());

const contactSchema = z.object({
  // International format without "+" or spaces, e.g. 94771234567
  whatsapp: nullable(z.string().trim().regex(/^\d{9,15}$/, 'Digits only, with the country code (for example 94771234567)')),
  email: nullable(z.string().trim().toLowerCase().email().max(200)),
  telegram: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().replace(/^@/, '') : v), // accept "@name" or "name"
    nullable(z.string().regex(/^[A-Za-z0-9_]{5,32}$/, 'Telegram username, 5 to 32 letters, numbers or _')),
  ),
  phone: nullable(z.string().trim().regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number')),
});

const updateSchema = z.object({
  contact: contactSchema.partial().optional(),
  site: z
    .object({
      name: optionalText(100).optional(),
      tagline: optionalText(200).optional(), // the big headline on the home page
      about: optionalText(20000).optional(), // the About page (Markdown)
    })
    .optional(),
});

type Contact = Record<'whatsapp' | 'email' | 'telegram' | 'phone', string | null>;
type Site = { name: Translated; tagline: Translated; about: Translated };

async function load() {
  const { rows } = await pool.query<{ key: string; value: unknown }>(
    "SELECT key, value FROM site_settings WHERE key IN ('contact', 'site')",
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const contact = { whatsapp: null, email: null, telegram: null, phone: null, ...(map.get('contact') as object) } as Contact;
  const site = { name: {}, tagline: {}, about: {}, ...(map.get('site') as object) } as Site;
  return { contact, site };
}

export const settingsPublicRouter = Router();
settingsPublicRouter.get('/public', async (req, res) => {
  const lang = langSchema.catch('en').parse(req.query.lang);
  const { contact, site } = await load();
  // Only channels that are set are returned; the website hides buttons for the rest.
  const channels = Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) as Partial<Contact>;
  res.json({
    data: { site: { name: pick(site.name, lang), tagline: pick(site.tagline, lang), about: pick(site.about, lang) }, contact: channels },
  });
});

export const settingsAdminRouter = Router();
settingsAdminRouter.get('/', async (_req, res) => {
  res.json({ data: await load() });
});

settingsAdminRouter.put('/', async (req, res) => {
  const b = updateSchema.parse(req.body);
  const current = await load();
  if (b.contact) {
    const merged = { ...current.contact, ...b.contact };
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_by) VALUES ('contact', $1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by`,
      [JSON.stringify(merged), req.admin!.id],
    );
  }
  if (b.site) {
    const merged = {
      name: b.site.name ? cleanTranslated(b.site.name) : current.site.name,
      tagline: b.site.tagline ? cleanTranslated(b.site.tagline) : current.site.tagline,
      about: b.site.about ? cleanTranslated(b.site.about) : current.site.about,
    };
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_by) VALUES ('site', $1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by`,
      [JSON.stringify(merged), req.admin!.id],
    );
  }
  await logAction(req.admin!.id, 'settings.updated', 'settings', undefined, { sections: Object.keys(b) });
  res.json({ data: await load() });
});
