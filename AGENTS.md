# Abaya Dhana Yathra: project rules

Read this before changing anything. It holds what the owner asked for, so we never drift from it.

## What this is
A website for **Abaya Dhana Yathra**, a volunteer-run community initiative in Sri Lanka (animals and people in need).
It is a **learning project** for Ajini (CSE undergraduate). Explain things as a mentor: beginner first, then deeper, short and relevant examples.
The founder and admin is Ajini's brother. Domain (not yet bought): abayadhanayathra.com.

## Hard requirements (never break these)
1. **No payments on the website.** No gateway, no bank or account details, no "donate $" buttons, no invented progress bars.
   "How to help" says: contact us and we will share the details.
   The **admin may record donations that were made outside the site** (amount, date, donor or anonymous, project or general fund), so the organisation can be open about money.
   Donors are private by default. A donor's name, photo, message and amounts appear on the public Donors page **only** with that donor's consent, each one separately, and the admin records when the consent was given.
   Money records are never hard-deleted (soft delete + `recorded_by`), so totals can always be checked.
2. **Connect donors to the admin directly** with WhatsApp (`wa.me`), Telegram (`t.me`) and email (`mailto`) buttons that open with a friendly pre-filled message.
   Buttons stay **hidden** until the admin saves the details in Settings. Never invent contact details.
3. **The organisation is not registered.** Never write "registered NGO", "charity number" or similar.
4. **Three roles:** Admin (the brother, manages everything), Volunteer (has an account, can sign in only after the admin approves it, and only reaches `/api/volunteer/*`), and Visitor (public, can browse and send feedback, no account).
   All accounts live in one `users` table with `role` (admin/volunteer) and `status` (pending/approved/rejected). New rows default to a pending volunteer; an admin is always approved (database CHECK).
   The role is read from the database on every request, never trusted from the token.
   **Finance (`/api/finance/*`, Step 9)** is open to the admin and to the approved volunteer whose position is **Treasurer** (checked in the database on every request). The Treasurer records and edits expenses, donations and other income and sees donor **names only**; budgets, goals, categories, the opening balance and donor details stay admin-only. Finance data is **never public**.
   **Real-time (Step 10):** private messages go only to the room `user:<id>`, which the server joins after checking the cookie. Public rooms (`project:<slug>`) carry only a slug; pages reload public data from the API. Notifications store a type + details, never ready-made text, and never private details (phones, emails, feedback text).
   **Social links:** "Follow us" links are stored in `site_settings` (key `social`). Each box accepts only its own site over https (`cleanSocialUrl` in `settings.routes.ts`), and tracking query strings are removed. The founder's personal accounts appear only with his permission.
   **AI assistant (Step 11):** only PUBLIC website data goes into its prompt (built in `assistant/knowledge.ts`); never drafts, contact details of volunteers or donors, finance or private feedback. The Gemini key stays on the server (`.env`); all Gemini code stays in `assistant/gemini.ts`. Conversations are not saved.
5. **Languages:** Sinhala (si), English (en), Tamil (ta). Every visitor-facing text exists in all three. Never invent translations of the organisation's own content. Empty means "fall back to English".
6. **Privacy:** testimonials are shown only with consent. Email, phone and name are never public (a donor's or volunteer's name only with their consent). Suggestions and complaints stay private. IPs are stored only as hashes. Never put photos of people, especially children, on the site without permission.
7. **Accessibility is required:** alt text on every image, keyboard use, visible focus, readable contrast, reduced motion respected, works on small phones.
8. **No invented content.** No fake statistics, testimonials, photos or names. Empty states invite action. Sample data must be clearly marked `[SAMPLE]`.

## Stack
- `frontend/` React 19 + TypeScript + Vite + Tailwind 4, react-router, i18next, react-hook-form + zod, react-markdown (no raw HTML).
- `backend/` Node + Express 5 + TypeScript, Zod validation, pg, JWT in an HTTP-only cookie, multer + sharp for photos.
- `database/` PostgreSQL 16 SQL migrations (node-pg-migrate). Docker runs the database locally.
- Deployment (later): Docker, Nginx, AWS EC2 + S3, Cloudflare. Not needed yet.

## Commands
```
docker compose up -d                       # database
cd backend  && npm run dev                 # API on :4000
cd frontend && npm run dev                 # site on :5173
cd backend  && npm test && npm run typecheck
cd frontend && npm run typecheck && npm run build
```

## Code rules
- TypeScript strict. Backend imports use `.js` extensions (NodeNext).
- Parameterized SQL only. Validate every input with Zod. Never trust the browser.
- Keep the generic content design: projects, plans, articles and animals share one router/config.
- `useEffect` callbacks must use a block body. Never return a value from an effect (this caused a blank page once).
- Comments explain *why*, for a learner. Prefer small files with one job.
- Frontend text lives in `frontend/src/i18n/{en,si,ta}.ts`. Add a key to all three files together (the types enforce it).
- After a change: typecheck, build, and run the tests that apply. Look at the page, not only the code.

## UI/UX rules (see `.claude/skills/abhaya-ui-ux/SKILL.md` for detail)
- Signature shapes: the **arch** (doorway) image frame and the **journey line** for plans.
- Logo: `frontend/public/logo-256.webp` (circle logo) in the header, admin sidebar and admin login. Browser tab icons (`favicon.ico`, `favicon-16/32.png`, `apple-touch-icon.png`, `icon-192/512.png`) use a simplified heart-and-hands version, because the Sinhala text in the logo is unreadable below about 40 px.
- Palette (taken from the logo): Navy `#1B1464` (main, headings, dark bands), Mist `#F1F3FA` and Mist-deep `#DFE3F3` (pale sections, borders), Gold `#F29F1D` (the one action colour; only as a background behind navy or ink text, never as text on white), Sky `#2B4AB8` (links, focus), Ink `#141533`, Muted `#4E5272`, Heart `#C8262E` (rarely: quote marks, errors). Tailwind classes: `bg-navy`, `text-sky`, `bg-gold` and so on.
- Fonts: Young Serif for headings, Atkinson Hyperlegible Next for body, Noto Sans/Serif Sinhala and Tamil.
- Avoid: cream + terracotta, dark + neon, identical card grids with grey shadows, all-caps labels, one-word headline accents, scattered motion.
- One page-load animation only. Everything else moves only in response to the user.

## Admin (CMS) rules
- Lives under `/admin`, behind login, never linked from the public menu, `noindex`.
- The admin is not technical. Plain words ("Publish", not "status = published"). Say what happened after every action. Confirm before anything permanent.
- Content has three states: Draft, Published, Archived. Nothing is public until published.
- Every image needs alt text before saving.

## Not done yet
Photo upload to S3, Open Graph share previews, deployment, domain purchase, native-speaker review of the si/ta drafts.
