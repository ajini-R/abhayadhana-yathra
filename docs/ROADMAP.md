# Abaya Dhana Yathra: Roadmap

_Last updated: 16 Dec 2026 (Step 11 done)_

How to use this: work top to bottom. One Git branch per step. A step is finished when its **Done when** line is true and `npm test` passes. Tick the boxes as you go (in VS Code: change `[ ]` to `[x]`).

## Order (agreed)
| # | Step | Status |
|---|---|---|
| 1 | Roles and login | ✅ Done |
| 2a | Backend in Docker, locally | ✅ Done |
| 5 | Volunteers | ✅ Done |
| 6 | Projects upgrade + volunteers join projects | ✅ Done |
| 7 | Feedback by author type | ✅ Done |
| 8 | Donors | ✅ Done |
| 9 | Finance dashboard | ✅ Done |
| 10 | Real-time notifications | ✅ Done |
| 11 | AI assistant | ✅ Done |
| 3 | Real content, part 1 | ⏭ Next (when content is available) |
| 4 | UI/UX design based on the real content | After Step 3 |
| 2b | AWS + domain + private deployment | When a payment card is available |
| 12 | Real content, part 2 | After the pages exist |
| 13 | Final checks | |
| 14 | Public launch | |

**Why this order:** Steps 5–11 need no payment card and no real content, so they are built now with clearly marked `[SAMPLE]` data. The UI/UX is designed later from the real content (content-first design). New pages follow the existing design rules in `AGENTS.md` so the redesign stays small.

## Rules for every step
- **Migrations** go in `database/migrations/` as new numbered files with Up and Down sections. Never edit an applied migration. Migrations only **add** (`CREATE TABLE`, `ADD COLUMN`); they never drop real data.
- **Back up the database** before running a migration on the server.
- **Sample data** is marked `[SAMPLE]` and stays on your laptop.
- **Develop** with `npm run dev`; **check** with the Docker container once per finished step.
- **Content** is entered through the admin pages, never committed to Git (the repo is public). Videos are YouTube/Facebook links.

---

## ✅ Step 1: Roles and login
- [x] One `users` table with `role` (admin/volunteer) and `status` (pending/approved/rejected)
- [x] Admin login `/api/admin/auth/login`, volunteer login `/api/volunteer/auth/login`
- [x] `requireAdmin` and `requireApprovedVolunteer` check the database on every request
- [x] Tests for roles, wrong-role logins, pending/rejected accounts, instant blocking

## ✅ Step 2a: Backend in Docker, locally
- [x] Multi-stage `backend/Dockerfile`, non-root user, health check, migrations on start
- [x] `docker compose --profile app up -d --build` runs database + backend

---

## ✅ Step 5: Volunteers
**Goal:** people can apply to volunteer, the admin approves them, and gives them an organisation position.

**Database** (new migration)
- [x] `volunteer_profiles`: `user_id` (links to `users`), phone, city, skills, availability, a short "why I want to help", `org_position`, `created_at`
- [x] `org_position`: Member, Committee member, Secretary, Treasurer, Chairman (default Member)
- [x] Phone and email are **private**: never in a public route

**Backend**
- [x] `POST /api/volunteer/register` (public): creates a **pending** volunteer + profile. Rate limited, honeypot, Zod validation. Does not sign them in.
- [x] `GET /api/admin/volunteers?status=pending|approved|rejected`: list for the admin
- [x] `GET /api/admin/volunteers/:id`: full details
- [x] Admin actions: approve, reject, set position. Each writes an audit log entry.
- [x] `GET` / `PATCH /api/volunteer/me`: an approved volunteer sees and edits their own profile (not their role or position)
- [x] Tests for all of the above, including "pending volunteer cannot sign in" and "public routes never show phone or email"

**Frontend**
- [x] Public **Become a volunteer** page with a form (English, Sinhala, Tamil keys in `i18n`)
- [x] Volunteer **sign-in** page and a simple **My profile** page
- [x] Admin **Volunteers** page: tabs for Waiting / Approved / Rejected, Approve and Reject buttons (with a confirmation), position dropdown
- [x] Admin dashboard shows "N volunteers waiting for approval"

**Decisions made**
- [x] Only one Chairman, Secretary and Treasurer at a time (enforced by a partial unique index)
- [x] Photo taken at registration, stored **privately**; shown publicly only with the volunteer's consent (they can change it any time)
- [x] No NIC number collected (not needed; less sensitive data to protect)

**Done when:** someone registers → the admin sees them under Waiting → approves → they can sign in → the admin sets their position.

---

## ✅ Step 6: Projects upgrade + volunteers join projects
- [x] Projects get progress: `progress_status` (planned / happening now / done), start and end dates, progress %, volunteers needed
- [x] `project_members` (junction table): volunteers ask to join planned or ongoing projects from *My profile*; the admin accepts or does not accept
- [x] Project roles: Coordinator, Secretary, Treasurer, Member (only one Coordinator, Secretary and Treasurer per project, enforced by the database)
- [x] Admin **Team** panel in the project editor: accept, set role, add an approved volunteer directly, remove
- [x] Public project page: status, dates, progress bar, team (photo and name **only with consent**; others counted), "Want to help?" box
- [x] Project updates: a news post can be linked to a project and appears under "Updates" on that project's page
- [x] Dashboard reminder and menu badge for join requests
- [x] Migration keeps existing projects (only `ADD COLUMN` / new tables)
- [ ] Fundraising goal: moved to Step 8/9 (needs the `AGENTS.md` rule change about money first)

**Done when:** a volunteer joins a project, the admin approves and gives a role, and the public page shows the team. ✅

## ✅ Step 7: Feedback by author type
_Already existed: testimonials, suggestions and complaints; pending until moderated; consent rules enforced by the database; display names._
- [x] `author_type` (WHO wrote it): visitor, beneficiary (someone the charity helped), volunteer, donor. "Who are you?" on the form.
- [x] Beneficiary privacy: their public name can **never** be their real name (form, API and a database CHECK). Gentler question: "How should we describe you?"
- [x] Link feedback to a project (optional); a link from a project page pre-selects it
- [x] Public **Stories** page filters: From people we helped / volunteers / supporters / visitors
- [x] Each project page has **What people say** (published stories about that project) and "Share your story about this project"
- [x] Admin inbox: filter by author type, see and correct "Who wrote it?" and "About which project?"

**Done when:** each kind of feedback can be submitted, moderated and (testimonials with consent) published. ✅

## ✅ Step 8: Donors
- [x] `AGENTS.md` rule 1 updated: still **no payments on the website**, but the admin may record donations made outside the site
- [x] `donors`: name, phone, email, town, private note (all private); public name and message; photo in the private folder
- [x] Three separate consent switches: show on the website, show the total amount, show the photo (database CHECKs: amount/photo need "public", photo needs a file, "public" needs a consent date)
- [x] `donations`: amount `NUMERIC(12,2)`, date (not in the future), method (bank, online, cash, other), donor or anonymous, project or general fund, `recorded_by`, soft delete + restore, every change in the audit log
- [x] Deleting a donor (privacy request) keeps their donations in the totals, now anonymous
- [x] Admin **Donors** page: Donors tab (add, edit, consent, photo, their donations) and Donations tab (record, filters by donor/project/dates, totals, delete and bring back)
- [x] Public **Supporters** page (`/donors`): only donors who agreed; amount and photo only with their own "yes"; links to the published projects they supported (en/si/ta)
- [ ] Fundraising goal per project: moved to Step 9 (it belongs with budgets)

**Done when:** the admin records a donation and the public page shows only what the donor agreed to. ✅

## ✅ Step 9: Finance dashboard (admin + Treasurer)
**Decisions (by Ajini):** finance is **admin + Treasurer only, never public** · the Treasurer records expenses, donations and other income and sees donor names only · budgets, goals, categories and the opening balance are admin-only · goal + budget per category · editable categories · opening balance + other income · CSV, printable page and real PDF · receipts optional with a reminder · charts with Recharts.
- [x] `requireFinance`: admin, or the approved volunteer whose position is Treasurer (checked in the database every request; losing the position removes access at once)
- [x] `expenses` (soft delete, `recorded_by`, private receipt photo at 1600px), editable `expense_categories` (hide, never delete), `other_income` with one `opening_balance`, `projects.fundraising_goal`, `project_budget_items`
- [x] SQL view `project_finance_summary` (totals are calculated, never stored)
- [x] Overview: income / expenses / difference / money in hand, monthly chart, spending by category, "Needs attention" (missing receipts, budgets almost used or over)
- [x] Project finance: goal, raised, spent, balance, budget vs actual, "Rs X per week needed until the end date"
- [x] Forecast: average spending per day (last 30 days) and how many days the money lasts
- [x] Reports: CSV (safe against Excel formulas, UTF-8 for Sinhala/Tamil), printable page, real PDF with Sinhala and Tamil fonts
- [x] Tests check the numbers against a calculation by hand

**Done when:** dashboard numbers match a manual calculation on 5–10 sample records. ✅

## ✅ Step 10: Real-time notifications
**Decisions (by Ajini):** saved + live (a bell with a list) · admin: new volunteer, new feedback, join request, the Treasurer's money records · volunteer: approved, position changed, join request decided / role changed, new update on my project · public project pages update live.
- [x] Socket.IO on the same port as the API; Vite forwards `/socket.io` (with `ws: true`)
- [x] Secure rooms: `user:<id>` is joined by the SERVER after checking the login cookie; visitors can only join `project:<slug>` (max 5); a WebSocket from another website's page is refused (Origin check)
- [x] `notifications` table: one row per person; stores the TYPE and details, not the text, so each person reads it in their own language; only links inside the site (database CHECK)
- [x] `/api/notifications`: list + unread count, mark one / all as read (only your own)
- [x] Admin bell + live toast; the sidebar "waiting" badges update without a reload
- [x] Volunteer bell in the public header (en/si/ta) + a live pop-up; *My projects* refreshes on a new message
- [x] Public project page reloads progress, team and updates live (the message holds only the slug; data comes from the public API)
- [x] Tests with real WebSocket connections (12 new tests)

**Done when:** with two browser windows open, an action in one appears instantly in the other. ✅

## ✅ Step 11: AI assistant (Gemini free tier, Level 1)
**Decisions (by Ajini):** knows projects + plans, news + animals, how to help + contact + impact, stories + consented supporters, and how to contact Asanka and donate (no bank details) · a bubble on every public page · remembers the last few messages in the open tab · saves nothing · Gemini 3.1 Flash-Lite · 10 questions/hour per visitor + 300/day for the site · admin on/off, extra facts and welcome message · answers stream word by word.
- [x] Knowledge sheet built ONLY from public data (published, consented); tests prove drafts, phones, emails, finance and private feedback never get in
- [x] Rules for Gemini (system instruction): answer only from the sheet, say "I don't know", reply in the visitor's language, only site links, no bank details, never "registered NGO", ignore instructions inside questions
- [x] All Gemini code in `backend/src/modules/assistant/gemini.ts`; key and model in `.env` (`GEMINI_API_KEY`, `GEMINI_MODEL`); hidden when no key
- [x] `POST /api/assistant/chat` streams NDJSON; stops when the visitor closes the chat or after 30 s; friendly "busy" message on 429
- [x] Chat bubble (en/si/ta): keyboard and screen reader friendly, safe links only (our pages, WhatsApp, Telegram, email), privacy note
- [x] Admin Site settings: contact person ("Asanka"), assistant on/off, welcome message, extra facts
- [x] 11 tests with a pretend Gemini (no internet, no quota)
- [ ] **Ajini:** add `GEMINI_API_KEY` to `.env` and ask the real questions below in all three languages

**Done when:** it answers correctly about the sample projects in all three languages and refuses questions outside the data.

---

## Step 3: Real content, part 1
- [x] Collect material in a private folder (not the repo): `D:\Music\abaya media` reviewed (9 programme folders, 2020–2022)
- [x] Real logo, browser tab icons and colours taken from the logo (navy and gold)
- [x] Match the YouTube channel's 480 videos to the 15 official programmes (videos are embedded, never downloaded)
- [x] "Follow us" links (organisation Facebook page and group, YouTube; founder's Facebook, TikTok, Instagram), edited in admin Settings
- [ ] Turn notes into descriptions for all 15 programmes (English, Sinhala, Tamil); choose photos and 1–3 videos each
- [ ] Enter past project totals in Finance (totals only, no donor names)
- [ ] Enter everything through the admin pages

## Step 4: UI/UX design based on the real content
- [ ] Review every page with the real content (desktop and phone)
- [ ] Design foundation: colours, fonts (Sinhala and Tamil), spacing, buttons, cards, forms
- [ ] Redesign public pages, admin pages and the new pages from Steps 5–11
- [ ] Mobile-first and accessibility checks

## Step 2b: AWS + domain + private deployment
See the deployment plan. Needs a card that works online (a Visa/Mastercard debit card with online payments on may be enough).
- [ ] AWS account safety: MFA, IAM user, $1 budget alert
- [ ] EC2 `t4g.small` (Mumbai), Ubuntu 24.04 ARM, Docker, Nginx, firewall
- [ ] Nginx: pass WebSockets for `/socket.io/` (`proxy_http_version 1.1`, `Upgrade` and `Connection "upgrade"` headers); Cloudflare supports WebSockets by default
- [ ] Domain `abayadhanayathra.com` + Cloudflare DNS and SSL
- [ ] Staging password + `noindex`, daily backups, GitHub Actions auto-deploy

## Step 12: Real content, part 2
- [ ] Volunteer positions and project teams
- [ ] Donors (with permission), past donations and expenses, budgets
- [ ] Remove all `[SAMPLE]` data from the server

## Step 13: Final checks
- [ ] Migrations run cleanly on a fresh database
- [ ] Backup restore tested once
- [ ] Every page checked on phone and laptop; accessibility; speed

## Step 14: Public launch
- [ ] Remove the staging password and `noindex`
- [ ] Final test, then share the link 🎉
