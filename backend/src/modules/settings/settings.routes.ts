import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { cleanTranslated, langSchema, optionalText, pick, type Translated } from '../../lib/i18n.js';
import { logAction } from '../audit/audit.service.js';
import { clearKnowledgeCache } from '../assistant/knowledge.js';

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
  // Step 11: the person visitors should contact (for example "Asanka"). Shown publicly.
  person: nullable(z.string().trim().min(2).max(60)),
});

// Step 11: the AI assistant's settings.
const assistantSchema = z.object({
  enabled: z.boolean(),
  welcome: optionalText(300), // first message in the chat, in en/si/ta
  extraFacts: z.string().trim().max(4000), // public facts the assistant should also know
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
  assistant: assistantSchema.partial().optional(),
});

type Contact = Record<'whatsapp' | 'email' | 'telegram' | 'phone' | 'person', string | null>;
type Site = { name: Translated; tagline: Translated; about: Translated };
export type AssistantSettings = { enabled: boolean; welcome: Translated; extraFacts: string };

export async function loadSettings() {
  const { rows } = await pool.query<{ key: string; value: unknown }>(
    "SELECT key, value FROM site_settings WHERE key IN ('contact', 'site', 'assistant')",
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const contact = { whatsapp: null, email: null, telegram: null, phone: null, person: null, ...(map.get('contact') as object) } as Contact;
  const site = { name: {}, tagline: {}, about: {}, ...(map.get('site') as object) } as Site;
  // The assistant is ON by default; it only works once a Gemini key is set on the server.
  const assistant = { enabled: true, welcome: {}, extraFacts: '', ...(map.get('assistant') as object) } as AssistantSettings;
  return { contact, site, assistant };
}
const load = loadSettings;

export const settingsPublicRouter = Router();
settingsPublicRouter.get('/public', async (req, res) => {
  const lang = langSchema.catch('en').parse(req.query.lang);
  const { contact, site } = await load();
  // Only channels that are set are returned; the website hides buttons for the rest.
  const { person, ...rest } = contact;
  const channels = Object.fromEntries(Object.entries(rest).filter(([, v]) => v)) as Partial<Contact>;
  res.json({
    data: {
      site: { name: pick(site.name, lang), tagline: pick(site.tagline, lang), about: pick(site.about, lang) },
      contact: channels,
      contactPerson: person,
    },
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
  if (b.assistant) {
    const merged = {
      enabled: b.assistant.enabled ?? current.assistant.enabled,
      welcome: b.assistant.welcome ? cleanTranslated(b.assistant.welcome) : current.assistant.welcome,
      extraFacts: b.assistant.extraFacts ?? current.assistant.extraFacts,
    };
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_by) VALUES ('assistant', $1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by`,
      [JSON.stringify(merged), req.admin!.id],
    );
  }
  clearKnowledgeCache(); // the assistant should use the new contact details and facts at once
  await logAction(req.admin!.id, 'settings.updated', 'settings', undefined, { sections: Object.keys(b) });
  res.json({ data: await load() });
});
