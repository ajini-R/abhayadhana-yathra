#!/usr/bin/env node
/**
 * Import the real content of Abhaya Dana Yathra into a running site, through the ADMIN API.
 *
 * Why through the API (and not straight into the database)?
 *   The API already checks everything: image cleaning and resizing, allowed video links, consent rules
 *   for donors, money formats and the audit log. So imported data is exactly as safe as typed data,
 *   and the same script can later fill the live site on AWS.
 *
 * The content itself is NOT in this repository (the repo is public). It lives in a private folder:
 *   website-content/
 *     programmes.json   15 programme pages (en/si/ta), videos, cover photo
 *     photos.json       which photo belongs to which programme, with alt text
 *     photos/<nn>/*.jpg web-size photos, faces of beneficiaries already blurred
 *     finance.json      past donations and expenses (admin + Treasurer only)
 *     import-state.json written by this script: what is already imported (safe to run again)
 *
 * Usage (Node 20+):
 *   node tools/import-content.mjs --site http://localhost:4000 --content "D:\Music\abaya media\website-content"
 *   options: --dry-run (only show what would happen)   --draft (import pages as drafts)
 *            --update-pages (rewrite pages that already exist; this overwrites edits made in admin)
 * You are asked for the admin email and password. The password is never shown or saved.
 * (For automatic runs you may set ADMIN_EMAIL and ADMIN_PASSWORD in the terminal instead.)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';

// ---------- command line ----------
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const SITE = (opt('--site') || 'http://localhost:4000').replace(/\/+$/, '');
const CONTENT = opt('--content');
const DRY = args.includes('--dry-run');
const DRAFT = args.includes('--draft');
const UPDATE_PAGES = args.includes('--update-pages'); // rewrite existing pages from programmes.json (overwrites edits made in admin)
if (!CONTENT) {
  console.error('Missing --content "<path to website-content>"');
  process.exit(1);
}
const file = (...p) => path.join(CONTENT, ...p);
const readJson = async (name, fallback) => {
  try {
    return JSON.parse(await fs.readFile(file(name), 'utf8'));
  } catch (e) {
    if (fallback !== undefined && e.code === 'ENOENT') return fallback;
    throw e;
  }
};

// ---------- progress (so the script can be run again safely) ----------
const STATE_FILE = file('import-state.json');
const state = Object.assign(
  { site: SITE, media: {}, videos: {}, projects: {}, categories: {}, donors: {}, donations: {}, expenses: {}, unpublished: {} },
  await readJson('import-state.json', {}),
);
if (state.site !== SITE) {
  // Ids from one site mean nothing on another site: start a separate state file.
  console.error(`import-state.json belongs to ${state.site}. Move it away (or delete it) before importing into ${SITE}.`);
  process.exit(1);
}
const save = () => (DRY ? Promise.resolve() : fs.writeFile(STATE_FILE, JSON.stringify(state, null, 1)));

// ---------- small HTTP helper that keeps the login cookie ----------
let cookie = '';
async function api(method, url, body, isForm = false) {
  if (DRY && method !== 'GET' && !url.includes('/auth/login')) return { data: { id: -1 } };
  const res = await fetch(SITE + url, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg = json?.error?.message || text;
    throw new Error(`${method} ${url} → ${res.status}: ${msg} ${json?.error?.details ? JSON.stringify(json.error.details) : ''}`);
  }
  return json;
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

// Same hidden typing as "npm run admin:create": nothing is shown while you type the password.
function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    let value = '';
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u0003') process.exit(1); // Ctrl+C
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
}

const step = (title) => console.log(`\n=== ${title} ===`);
const listAll = async (url) => {
  const out = [];
  for (let page = 1; page < 100; page++) {
    const r = await api('GET', `${url}${url.includes('?') ? '&' : '?'}limit=50&page=${page}`);
    out.push(...r.data);
    if (!r.meta || page >= r.meta.totalPages) break;
  }
  return out;
};

// ---------- 0. sign in ----------
const email = process.env.ADMIN_EMAIL || (await ask('Admin email: '));
const password = process.env.ADMIN_PASSWORD || (await askHidden('Admin password (hidden): '));
await api('POST', '/api/admin/auth/login', { email, password });
console.log(`Signed in to ${SITE}${DRY ? ' (dry run: nothing will be changed)' : ''}`);

const programmes = await readJson('programmes.json');
const photos = await readJson('photos.json'); // { "p03-006": { "prog": "03", "alt": {en,si,ta} } }
const finance = await readJson('finance.json', { categories: [], donations: [], expenses: [] });

// ---------- 1. hide the [SAMPLE] test content (nothing is deleted) ----------
step('Unpublish [SAMPLE] content');
for (const kind of ['projects', 'plans', 'articles', 'animals']) {
  const items = await listAll(`/api/admin/${kind}?status=published`);
  for (const it of items) {
    const label = it.title?.en || it.name || '';
    if (!label.includes('[SAMPLE]')) continue;
    await api('POST', `/api/admin/${kind}/${it.id}/unpublish`);
    state.unpublished[`${kind}:${it.id}`] = label;
    console.log(`  hidden: ${kind} "${label}"`);
  }
}
for (const it of (await api('GET', '/api/admin/impact')).data) {
  if (!it.isVisible || !JSON.stringify(it.label).includes('[SAMPLE]')) continue;
  await api('PATCH', `/api/admin/impact/${it.id}`, { isVisible: false });
  state.unpublished[`impact:${it.id}`] = it.label.en;
  console.log(`  hidden: impact number "${it.label.en}"`);
}
await save();

// ---------- 2. photos ----------
step('Upload photos');
const pids = Object.keys(photos).sort();
let n = 0;
for (const pid of pids) {
  n++;
  if (state.media[pid]) continue;
  const p = photos[pid];
  const buf = await fs.readFile(file('photos', p.prog, `${pid}.jpg`));
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'image/jpeg' }), `${pid}.jpg`);
  form.append('altEn', p.alt.en);
  form.append('altSi', p.alt.si);
  form.append('altTa', p.alt.ta);
  form.append('inGallery', 'true');
  const r = await api('POST', '/api/admin/media', form, true);
  state.media[pid] = r.data.id;
  if (n % 10 === 0 || n === pids.length) {
    await save();
    console.log(`  ${n}/${pids.length}`);
  }
}
await save();

// ---------- 3. YouTube videos (embedded, never downloaded) ----------
step('Add YouTube videos');
for (const pr of programmes) {
  for (const id of pr.videos) {
    if (state.videos[id]) continue;
    const r = await api('POST', '/api/admin/media/video', { url: `https://www.youtube.com/watch?v=${id}`, caption: pr.title, inGallery: true });
    state.videos[id] = r.data.id;
    await save();
  }
}
console.log(`  ${Object.keys(state.videos).length} videos`);

// ---------- 4. the 15 programme pages ----------
step('Create programme pages');
const existing = new Map((await listAll('/api/admin/projects')).map((p) => [p.slug, p.id]));
for (const pr of programmes) {
  const own = pids.filter((pid) => photos[pid].prog === pr.prog);
  const photoIds = own.map((pid) => state.media[pid]).filter(Boolean);
  const videoIds = pr.videos.map((v) => state.videos[v]).filter(Boolean);
  const mediaIds = [...videoIds, ...photoIds].slice(0, 60); // the API allows 60 per page; the rest stay in the gallery
  const body = {
    slug: pr.slug,
    title: pr.title,
    summary: pr.summary,
    body: pr.body,
    category: pr.category,
    sortOrder: pr.sortOrder,
    isFeatured: pr.isFeatured,
    progressStatus: pr.progressStatus,
    ...(pr.startDate ? { startDate: pr.startDate } : {}),
    coverMediaId: pr.cover && state.media[pr.cover] ? state.media[pr.cover] : null,
    mediaIds,
  };
  const id = state.projects[pr.slug] || existing.get(pr.slug);
  if (id && !UPDATE_PAGES) {
    // The page already exists: keep the admin's own edits (text, photos, Publish) untouched.
    state.projects[pr.slug] = id;
    continue;
  }
  if (id) {
    await api('PATCH', `/api/admin/projects/${id}`, body);
    state.projects[pr.slug] = id;
    console.log(`  updated: ${pr.slug}`);
  } else {
    const r = await api('POST', '/api/admin/projects', { ...body, status: DRAFT ? 'draft' : 'published' });
    state.projects[pr.slug] = r.data.id;
    console.log(`  created: ${pr.slug} (${mediaIds.length} photos and videos)`);
  }
  await save();
}

// ---------- 5. finance (private) ----------
step('Finance: categories');
const cats = new Map((await api('GET', '/api/finance/categories')).data.map((c) => [c.name, c.id]));
for (const name of finance.categories) {
  if (!cats.has(name)) cats.set(name, (await api('POST', '/api/finance/categories', { name })).data.id);
}
for (const [name, id] of cats) state.categories[name] = id;
await save();

step('Finance: donors (private records) and past donations');
const knownDonors = new Map((await api('GET', '/api/admin/donors/options')).data.map((d) => [d.name, d.id]));
for (const [i, d] of finance.donations.entries()) {
  const key = `${d.project}|${d.donor}|${d.amount}|${d.date}|${i}`;
  if (state.donations[key]) continue;
  // donor null = the statement does not say who gave it -> recorded as anonymous
  let donorId = d.donor ? state.donors[d.donor] || knownDonors.get(d.donor) : null;
  if (d.donor && !donorId) {
    const r = await api('POST', '/api/admin/donors', { name: d.donor, note: 'Imported from the 2020 statements.', isPublic: false });
    donorId = r.data.id;
  }
  if (d.donor) state.donors[d.donor] = donorId;
  const r = await api('POST', '/api/admin/donations', {
    donorId,
    projectId: state.projects[d.project],
    amount: String(d.amount),
    donatedOn: d.date,
    method: d.method,
    note: d.note,
  });
  state.donations[key] = r.data.id;
  if (i % 20 === 0) await save();
}
await save();
console.log(`  ${Object.keys(state.donations).length} donations`);

step('Finance: past expenses');
for (const [i, e] of finance.expenses.entries()) {
  const key = `${e.project}|${e.description}|${e.amount}|${e.date}|${i}`;
  if (state.expenses[key]) continue;
  const r = await api('POST', '/api/finance/expenses', {
    amount: String(e.amount),
    spentOn: e.date,
    categoryId: state.categories[e.category] || cats.get(e.category),
    projectId: state.projects[e.project],
    description: e.note && `${e.description}. ${e.note}`.length <= 300 ? `${e.description}. ${e.note}` : e.description,
    method: e.method,
  });
  state.expenses[key] = r.data.id;
  if (i % 20 === 0) await save();
}
await save();
console.log(`  ${Object.keys(state.expenses).length} expenses`);

step('Finance: other income');
state.income ??= {};
for (const [i, inc] of (finance.income ?? []).entries()) {
  const key = `${inc.project}|${inc.source}|${inc.amount}|${inc.date}|${i}`;
  if (state.income[key]) continue;
  const r = await api('POST', '/api/finance/income', {
    kind: inc.kind,
    amount: String(inc.amount),
    receivedOn: inc.date,
    source: inc.source,
    projectId: state.projects[inc.project],
    method: inc.method,
    note: inc.note,
  });
  state.income[key] = r.data.id;
  await save();
}
console.log(`  ${Object.keys(state.income).length} other income`);

console.log(`\nDone. Open ${SITE.replace(':4000', ':5173')}/projects to see the pages, and the admin Finance page for the money records.`);
