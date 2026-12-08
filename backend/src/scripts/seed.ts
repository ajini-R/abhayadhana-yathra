import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db/pool.js';

// npm run seed          -> default settings only (safe for any environment)
// npm run seed:sample   -> also adds clearly labelled [SAMPLE] content for development
const here = path.dirname(fileURLToPath(import.meta.url));
const withSample = process.argv.includes('--sample');

const PLACEHOLDER = 'Placeholder text. Replace this with the real story in the CMS.';

async function seedDefaults() {
  const sql = await fs.readFile(path.resolve(here, '../../../database/seeds/001_defaults.sql'), 'utf8');
  await pool.query(sql);
  console.log('Default settings ready.');
}

async function seedSample() {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM projects WHERE title->>'en' LIKE '[SAMPLE]%'");
  if ((rows[0]?.n ?? 0) > 0) {
    console.log('Sample content already exists. Nothing added.');
    return;
  }
  const now = new Date();
  const t = (en: string) => JSON.stringify({ en });

  const projects: [string, string, string, boolean][] = [
    ['sample-community-project', '[SAMPLE] Community Support Project', 'project', true],
    ['sample-baw-baw-yathra', '[SAMPLE] Baw Baw Yathra', 'baw_baw_yathra', true],
    ['sample-shelter', '[SAMPLE] Animal Shelter', 'shelter', false],
  ];
  for (const [i, [slug, title, category, featured]] of projects.entries()) {
    await pool.query(
      `INSERT INTO projects (slug, category, title, summary, body, status, is_featured, sort_order, published_at)
       VALUES ($1,$2,$3,$4,$5,'published',$6,$7,$8)`,
      [slug, category, t(title), t(PLACEHOLDER), t(`${PLACEHOLDER}\n\nThis page supports **bold text**, lists and links.`), featured, i, now],
    );
  }

  const plans: [string, string, string][] = [
    ['sample-plan-one', '[SAMPLE] A plan that is being prepared', 'planned'],
    ['sample-plan-two', '[SAMPLE] A plan that is under way', 'ongoing'],
  ];
  for (const [i, [slug, title, planStatus]] of plans.entries()) {
    await pool.query(
      `INSERT INTO future_plans (slug, title, description, plan_status, status, sort_order, published_at)
       VALUES ($1,$2,$3,$4,'published',$5,$6)`,
      [slug, t(title), t(PLACEHOLDER), planStatus, i, now],
    );
  }

  await pool.query(
    `INSERT INTO articles (slug, title, excerpt, body, status, published_at)
     VALUES ('sample-news', $1, $2, $3, 'published', $4)`,
    [t('[SAMPLE] A news story'), t(PLACEHOLDER), t(PLACEHOLDER), now],
  );

  for (const [slug, name, species] of [['sample-animal-one', '[SAMPLE] Animal One', 'Dog'], ['sample-animal-two', '[SAMPLE] Animal Two', 'Cat']]) {
    await pool.query(
      `INSERT INTO animals (slug, name, species, story, status, published_at) VALUES ($1,$2,$3,$4,'published',$5)`,
      [slug, name, species, t(PLACEHOLDER), now],
    );
  }

  const stats: [string, number, string][] = [
    ['[SAMPLE] First number', 100, '+'],
    ['[SAMPLE] Second number', 25, ''],
    ['[SAMPLE] Third number', 12, '+'],
  ];
  for (const [i, [label, value, suffix]] of stats.entries()) {
    await pool.query('INSERT INTO impact_stats (label, value, suffix, sort_order) VALUES ($1,$2,$3,$4)', [t(label), value, suffix, i]);
  }
  console.log('Sample content added (no testimonials, no photos). Remove it by archiving items in the CMS.');
}

async function main() {
  await seedDefaults();
  if (withSample) await seedSample();
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
