import { pool } from '../../db/pool.js';
import { pick, type Lang } from '../../lib/i18n.js';
import { loadSettings } from '../settings/settings.routes.js';

/**
 * Step 11: the assistant's "knowledge sheet".
 *
 * WHY: Gemini knows nothing about Abaya Dhana Yathra. Before every question we give it a short
 * text with the facts from OUR website, and tell it to answer only from that text.
 * (This simple form of "retrieval" is called "Level 1": the whole sheet fits in one prompt.)
 *
 * PRIVACY RULE: only things that are ALREADY PUBLIC on the website go into this sheet:
 * published content, consented stories and supporters, and the contact buttons. Never phones of
 * volunteers, never emails of donors, never finance, never drafts. If a fact is not in the sheet,
 * Gemini cannot leak it, however cleverly someone asks.
 */

const MAX_TEXT = 600; // characters kept from each long text (descriptions are cut, not whole pages)
const MAX_SHEET = 40_000; // safety limit for the whole sheet (about 10,000 tokens)

/** Turn Markdown into short plain text: no images, no link syntax, no extra spaces. */
export function plain(text: string, max = MAX_TEXT): string {
  const t = text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // [text](url) → text
    .replace(/[#*_>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

/** The text in the visitor's language, falling back to English (pick does this). */
const tr = (v: unknown, lang: Lang) => plain(pick(v, lang));

let cache: { lang: Lang; at: number; text: string }[] = [];
const CACHE_MS = 60_000;

/** For tests and after saving settings: forget the cached sheets. */
export function clearKnowledgeCache() {
  cache = [];
}

export async function buildKnowledge(lang: Lang): Promise<string> {
  // The sheet is built from many queries, so it is kept for one minute (per language).
  const hit = cache.find((c) => c.lang === lang && Date.now() - c.at < CACHE_MS);
  if (hit) return hit.text;

  const { contact, site, assistant, social } = await loadSettings();
  const parts: string[] = [];
  const add = (heading: string, lines: string[]) => {
    if (lines.length) parts.push(`## ${heading}\n${lines.join('\n')}`);
  };

  // ---------- About the organisation ----------
  add('About the organisation', [
    `Name: ${pick(site.name, lang) || 'Abaya Dhana Yathra'}`,
    'A volunteer-run community initiative in Sri Lanka that helps animals and people in need.',
    'It is NOT a registered NGO or charity and has no charity number.',
    site.tagline && pick(site.tagline, lang) ? `Motto: ${tr(site.tagline, lang)}` : '',
    site.about && pick(site.about, lang) ? `About: ${plain(pick(site.about, lang), 1500)} (page: /about)` : 'More: /about',
  ].filter(Boolean));

  // ---------- How to contact and how to donate (rule 1: no payments, no bank details) ----------
  const person = contact.person || 'our team';
  const channels: string[] = [];
  if (contact.whatsapp) channels.push(`WhatsApp: https://wa.me/${contact.whatsapp}`);
  if (contact.telegram) channels.push(`Telegram: https://t.me/${contact.telegram}`);
  if (contact.email) channels.push(`Email: mailto:${contact.email}`);
  if (contact.phone) channels.push(`Phone: ${contact.phone}`);
  add('Contact and donations', [
    `Contact person: ${person}.`,
    channels.length ? `Ways to contact ${person}: ${channels.join(' | ')}` : 'Contact details are not published yet; visitors can use the feedback form at /feedback.',
    'Contact page: /contact',
    `How to donate: the website takes NO payments and shows NO bank details. People who want to give money or goods contact ${person} (links above), who shares the details personally. Page: /donate`,
    'Volunteering: apply on /volunteer; the admin approves new volunteers.',
    'Feedback, suggestions or a story: /feedback',
  ]);

  // ---------- Social media (public links set by the admin) ----------
  const founder = contact.person || 'the founder';
  const socialLines: Array<[string, string | null]> = [
    ['Facebook page', social.facebookPage],
    ['Facebook group', social.facebookGroup],
    ['YouTube channel (videos of the projects)', social.youtube],
    [`${founder} on Facebook`, social.founderFacebook],
    [`${founder} on TikTok`, social.tiktok],
    [`${founder} on Instagram`, social.instagram],
  ];
  add('Follow us', socialLines.filter(([, url]) => url).map(([label, url]) => `${label}: ${url}`));

  // ---------- Projects (published only) ----------
  const { rows: projects } = await pool.query(
    `SELECT slug, title, summary, body, progress_status, start_date, end_date, progress_percent, volunteers_needed
       FROM projects WHERE status = 'published' ORDER BY (progress_status = 'ongoing') DESC, start_date DESC NULLS LAST LIMIT 30`,
  );
  add('Projects', projects.map((p) => {
    const bits = [`- ${tr(p.title, lang)} [${p.progress_status}]`];
    if (p.start_date) bits.push(`from ${p.start_date}${p.end_date ? ` to ${p.end_date}` : ''}`);
    if (p.progress_percent !== null) bits.push(`progress ${p.progress_percent}%`);
    if (p.volunteers_needed) bits.push(`needs ${p.volunteers_needed} volunteers`);
    const text = tr(p.summary, lang) || tr(p.body, lang);
    return `${bits.join(', ')}. ${text} (page: /projects/${p.slug})`;
  }));

  // ---------- Future plans ----------
  const { rows: plans } = await pool.query(
    `SELECT title, description, plan_status, target_date FROM future_plans WHERE status = 'published' ORDER BY sort_order, id LIMIT 20`,
  );
  add('Future plans (page: /plans)', plans.map((p) =>
    `- ${tr(p.title, lang)} [${p.plan_status}]${p.target_date ? `, target ${p.target_date}` : ''}. ${tr(p.description, lang)}`));

  // ---------- News ----------
  const { rows: news } = await pool.query(
    `SELECT slug, title, excerpt, body, published_at::date::text AS day FROM articles WHERE status = 'published' ORDER BY published_at DESC LIMIT 12`,
  );
  add('Latest news', news.map((a) => `- ${a.day}: ${tr(a.title, lang)}. ${tr(a.excerpt, lang) || plain(pick(a.body, lang), 300)} (page: /news/${a.slug})`));

  // ---------- Shelter animals ----------
  const { rows: animals } = await pool.query(
    `SELECT name, species, care_status, story FROM animals WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 20`,
  );
  add('Animals at the shelter (page: /shelter)', animals.map((a) => `- ${a.name} (${a.species}, ${a.care_status}). ${plain(pick(a.story, lang), 300)}`));

  // ---------- Impact numbers ----------
  const { rows: impact } = await pool.query(`SELECT label, value, suffix FROM impact_stats WHERE is_visible = TRUE ORDER BY sort_order, id`);
  add('Impact so far', impact.map((i) => `- ${tr(i.label, lang)}: ${i.value}${i.suffix ?? ''}`));

  // ---------- Stories (published testimonials only, with their public name) ----------
  const { rows: stories } = await pool.query(
    `SELECT display_name, message FROM feedback WHERE is_published = TRUE AND type = 'testimonial' ORDER BY published_at DESC LIMIT 8`,
  );
  add('What people say (page: /stories)', stories.map((s) => `- ${s.display_name ?? 'A supporter'}: "${plain(s.message, 300)}"`));

  // ---------- Supporters (only donors who agreed to be shown; amount only with its own consent) ----------
  const { rows: donors } = await pool.query(
    `SELECT COALESCE(d.public_name, d.name) AS name, d.public_message AS message,
            CASE WHEN d.show_amount THEN (SELECT SUM(x.amount)::text FROM donations x WHERE x.donor_id = d.id AND x.deleted_at IS NULL) END AS total
       FROM donors d WHERE d.is_public = TRUE ORDER BY d.id DESC LIMIT 20`,
  );
  add('Supporters who agreed to be thanked publicly (page: /donors)', donors.map((d) =>
    `- ${d.name}${d.total ? ` (gave Rs ${d.total})` : ''}${d.message ? `: "${plain(d.message, 200)}"` : ''}`));

  // ---------- Extra facts typed by the admin ----------
  if (assistant.extraFacts.trim()) add('Extra facts from the admin', [plain(assistant.extraFacts, 4000)]);

  let text = parts.join('\n\n');
  if (text.length > MAX_SHEET) text = `${text.slice(0, MAX_SHEET)}\n…(cut)`;
  cache = [...cache.filter((c) => c.lang !== lang), { lang, at: Date.now(), text }];
  return text;
}
