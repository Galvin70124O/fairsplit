# FairSplit
Budget-aware expense manager for hostel students (college project).

## Stack
- npm workspaces monorepo: root `package.json` with `client/` and `server/`.
- Frontend: `client/`, React 18 + TypeScript + Vite, recharts, lucide-react. Dev server on http://localhost:5173.
- Backend: `server/`, Node.js + Express 4 + TypeScript (ESM), zod validation, JWT + bcryptjs auth. API on http://localhost:4000 (`/health`, routes under `/api`).
- Database: PostgreSQL 16 (via `docker-compose.yml`) with Prisma 6. Schema and seed in `prisma/` at the repo root.

## Run and test
- On Windows PowerShell use `npm.cmd` instead of `npm`.
- Setup: copy `.env.example` to `.env`, then `docker compose up -d postgres`, `npm install`, `npm run db:generate`, `npm run db:migrate -- --name init`, optionally `npm run db:seed` (demo password `password123`).
- Start: `npm run dev` (runs server and client together via concurrently).
- Tests: `npm test` runs the unit tests (Vitest from `server/`: `server/src/**/*.test.ts` and `client/src/split.test.ts`). `npm run test:api` runs supertest API tests (`server/test/*.api.test.ts`) against `TEST_DATABASE_URL` only. They skip without it, and `server/test/guard.ts` refuses to run if it matches `DATABASE_URL` (env or `.env`). NEVER point them at Neon.
- CI: `.github/workflows/ci.yml` (Node 22, postgres:16 service; `npm ci`, `prisma migrate deploy`, unit and API tests, build) runs on push and PRs to main.
- Build: `npm run build`.
- Demo data: `npm run db:demo` builds a persistent local demo workspace on the fixed logins galvin@, charan@, harish@, arjun@, priya@, rahul@ and sneha@example.com (password `password123`), replacing the previous one, so reruns never duplicate anything. It uses the same `buildDemoWorkspace()` as the Admin page.
- Admins: `ADMIN_EMAILS` (comma-separated, case-insensitive) in `.env` and on Render. Admins get Admin in the avatar menu.

## Status
- Done: auth, groups (create/join by invite/owner removal/optimized transfers), expenses with equal/exact/percentage/shares/custom splits, dashboard, budget usage, categories, notifications; React UI with light/dark theme.
- Done (2026-10-18): group split editor in `client/src/AddExpense.tsx`. You can pick the payer, tick or untick participants, and use any of the 4 split modes with a live per-person preview (`client/src/split.ts` mirrors `server/src/lib/money.ts`), a "Split evenly" helper and Save disabled until the split is valid. The server's percentage check now compares in hundredths, so decimals like 33.33/33.33/33.34 pass.
- Fixed (2026-10-18): split editor review. Group switches no longer show or submit stale members, personal expenses always save as EQUAL, saving opens the group the expense was saved to, and `calculateSplit` rejects negative or fractional EXACT shares. Client/server split parity is enforced by `client/src/split.test.ts` (run by the server Vitest via `server/vitest.config.ts`, excluded from the client tsc build).
- Done (2026-10-18): professional redesign (superseded by the 2026-10-26 "Shared Table" restyle below). Light theme by default; dark is an opt-in neutral grey from the avatar menu (`fairsplit_theme_v3`). System UI font, one brand teal (#0f766e), tokens in `client/src/styles.css`, split-circle logo (`LogoMark` in `ui.tsx`, also the favicon). Top header nav (no sidebar), 4-item tab bar on phones. Overview, Groups, Expenses (filters), Budgets and Notifications are tables. The group page has sections. Add/Edit has a form plus a summary panel. The public landing page is at `/` (`pages/Landing.tsx`), with sign-in at `/signin` and `/register`. The Overview owed/owe figures come from per-group balances.
- Fixed (2026-10-18): the restyle review brought `--muted` (both themes), the light `--accent`/`--pos` (now emerald-700) and the avatar initials to WCAG AA contrast (>= 4.5:1). The add-expense form rows are balanced (Description full width, Amount + Date paired). Every page was checked at 1280px and 375px in dark and light with no console errors.
- Fixed (2026-10-18): the Dashboard "Budget left" figure used a local-time month start and missed budgets (stored at UTC month start) on non-UTC machines. The add-expense form overflowed its card at 375px. Logging out now resets the page and selected group. Each page was checked at 1280px and 375px in light and dark mode with no console errors.
- Done (2026-10-18): settle-up. `Settlement` has status PENDING/CONFIRMED/REJECTED, method UPI/CASH, reference and confirmedAt (migration `settlement_status`). Balances come from `groupBalances()` in `money.ts`: expenses plus CONFIRMED settlements, before `optimizeSettlements`. The payer marks a payment, the receiver confirms or rejects it, and the payer can cancel it while it is pending (routes in `groups.ts` and `routes/settlements.ts`). Each step notifies the other person (type `SETTLEMENT_REMINDER`).
- Done (2026-10-18): edit/delete expenses (`PUT`/`DELETE /api/expenses/:id`, payer or group owner only; one shared `parseExpense()`). Edit reuses `AddExpense` with `expenseId`. Stored `ExpenseParticipant.value` is paise for EXACT and hundredths for PERCENTAGE/SHARES (the Int column used to truncate 33.33 to 33); `editValues()` in `split.ts` rebuilds the form, including from older rows.
- Done (2026-10-19): dashboard forecast. `GET /api/dashboard/trend` returns 6 UTC months of my share plus `forecastMonth()` (`server/src/lib/forecast.ts`, pure). Recurring bills (description, ignoring case, month names and years, also seen in at least 2 of the previous 3 months) count once: paid ones as paid, unpaid ones at their latest amount. Only variable spending is projected from the daily pace, blended with the 3-month variable average before day 7. The result includes the breakdown and the method text. Overview's budget figure is the Budgets data (budgeted categories only). Group and Expenses lists are paged 15 at a time (`take`/`skip` on `GET /groups/:id` and `GET /expenses`) with month headings; balances still use all expenses.
- Done (2026-10-18): polish. Reusable `Modal` (Esc, focus trap, bottom sheet on phones), toasts (`client/src/toast.tsx`), skeleton loaders, `:focus-visible` ring.
- Fixed (2026-10-18): Express 4 ignored rejected promises, so any thrown error in an async route crashed the API. All routers use `createRouter()` (`server/src/lib/router.ts`), and `HttpError` sets the response status.
- Demo data (2026-10-19): the Neon DB holds the demo dataset. Room 214 has 6 months of rent, mess, utilities and casual expenses, 12 confirmed UPI payments and 1 pending payment to Galvin. Goa Trip – Sept is fully settled. CSE Project Team has project costs. Galvin's October budgets show Food at 85% and Entertainment over. The stray `galvin@gmail.com` account (no data) was deleted on 2026-10-19.
- Live DB wiped on 2026-10-19; run npm run db:seed then npm run db:demo to restore demo data.
- Live DB wiped on 2026-10-19; demo data is now created per-session from the Admin page.
- Done (2026-10-19): UPI pay. `User.upiId` (migration `user_upi_id`); Profile page (name, UPI ID `name@handle`, password change). "Pay ₹X via UPI" on suggested payments: a `upi://pay` link on phones, a QR code (`qrcode`) plus Copy UPI ID on desktop (`client/src/UpiPay.tsx`), then Mark as paid. Demo users have fake `name.demo@fairsplit` IDs with a "don't send real money" note.
- Done (2026-10-19): group management. Owner: rename, regenerate the invite code, delete (type the name; deletes expenses too because `Expense.group` is SetNull). Members leave; the owner removes members. Both are blocked while that person's balance isn't zero or a payment is pending. Invite codes are random (`server/src/lib/inviteCode.ts`, 10 chars without 0/O/1/I/L). The seeds find groups by owner + name.
- Done (2026-10-19): recurring bills (migration `recurring_bills`). `RecurringExpense` templates (dayOfMonth 1-28, participantValues) are created from Add expense > Repeats monthly. `materialiseDue()` (`server/src/lib/recurring.ts`) runs at start, hourly and lazily (group page, overview, recurring list). It is idempotent via the unique `Expense(recurringExpenseId, recurringPeriod)`, notifies members, and pauses a template if someone on it left. The group page has a Recurring bills section with Pause/Resume and Delete. The forecast prefers templates over description matching. Demo: Room 214 rent, mess and Wi-Fi are templates.
- Fixed (2026-10-19): `optimizeSettlements` is deterministic (largest debt to largest credit, ties by id). Before, the suggestions depended on DB row order.
- Done (2026-10-19): security. Login/register rate limit (10 per 15 min per IP, `AUTH_RATE_LIMIT` overrides; `trust proxy` set for Render), helmet (CSP checked against the prod build), 100 kB JSON limit, error responses without stacks or internal details (`server/src/middleware/errors.ts`). `app.ts` holds the app; `server.ts` listens and runs the scheduler.
- Done (2026-10-19): admin-only demo mode (migration `demo_mode`: `User.isDemo`, `User.demoExpiresAt`).
  - `server/src/lib/demoWorkspace.ts` builds a complete isolated workspace (7 demo users, Room 214 with 6 months and recurring bills, settled Goa trip, CSE group, budgets, payments, notifications) in memory, checks zero-sum, and writes it in one transaction (~1–2 s).
  - Admin routes (`/api/admin/*`, 404 for non-admins): stats (real data only), create, list and delete demos. `POST /api/demo/reset` is for demo users.
  - The hourly job deletes expired workspaces (24 h); `deleteDemoUsers` refuses non-demo users and groups with outside members.
  - Isolation: demo users can't join groups or change their password or UPI ID, real users can't join demo groups, and `@demo.fairsplit` emails can't register.
  - Client: the Admin page opens a demo in a new tab via `/#demo=<token>`, which moves into that tab's sessionStorage (`api.ts`), so the admin tab stays signed in. A demo banner offers Reset and Exit.
- Done (2026-10-26, branch `ui-restyle`, not merged): "Shared Table" visual identity, client UI only (no API, server, Prisma or `split.ts` changes). Spec in `DESIGN_SYSTEM.md`.
  - Warm paper/ink palette with teal brand, clay/saffron/stone status colours (all text >= 4.5:1 in both themes), warm charcoal dark theme, self-hosted Bricolage Grotesque + Inter (`@fontsource-variable/*`), pre-paint theme script `client/public/theme-init.js` (a file, because of the CSP).
  - Signature pieces: split ring (`SplitRing`/`RingWithLegend` in `ui.tsx`), receipt cards (`Receipt.tsx`), settle-up handoff cards with stamps (`Handoff.tsx`), fairness meter (`Fairness.tsx`; display only).
  - `GET /api/groups/:id/shares?months=3` (read-only, members only, else 403; months 1-12, default 3) returns per-member `paidCents`/`shareCents` over the current UTC month plus the previous N-1, from every expense (not paged). The group header ring and the fairness meter use it.
  - Phones: bottom tab bar (Home, Groups, raised +, Activity, Profile); Add/Edit expense opens as a bottom sheet over the current page and remounts it after a save. Profile holds Budgets/Notifications/theme/sign out on phones.
  - Group page has tabs (Expenses, Balances, Settle up, Recurring). Keyboard: tabs, segmented controls and menus support arrow keys.
  - Sounds (`client/src/feedback.ts`, Web Audio, no files): one delegated pointerdown listener plays a ~25 ms click on elements with `data-sound="click"` (primary/secondary `.btn`, tab bar, "+", the split-type control); "clink" when you confirm a payment, "chime" when that leaves the group settled; `navigator.vibrate` on Android. On by default; Profile > Sounds saves `fairsplit_sounds` in localStorage. Silent before the first interaction and while the tab is hidden.
  - Checked at 375px and 1280px in light and dark via a demo workspace from the Admin page: no console errors, no horizontal scroll. The group-card ring shows members only (spending shares there would need an extra request per group).
- Security note: the JWT is kept in `localStorage`, so any XSS could read it. The next step is an httpOnly, Secure, SameSite cookie (plus CSRF protection) instead of the Authorization header.
- Not started: real OCR for receipts (returns "not configured"), real AI provider (data-based fallback only), group ownership transfer, httpOnly-cookie auth.
- Fixed (2026-10-15): client build was broken by mismatched parentheses in `.map()` callbacks in `client/src/App.tsx`; `npm run build` now passes.

- Deploy (2026-10-18): database on Neon (`DATABASE_URL` in `.env`, first migration `prisma/migrations/*_init`). Hosting on Render via `render.yaml`: one free web service; in production the Express server also serves `client/dist`, and the client calls same-origin `/api`.
- Git (2026-10-18): private GitHub repo https://github.com/Galvin70124O/fairsplit, branch `main` tracks `origin/main`. `.env`, `node_modules`, `dist` and `*.tsbuildinfo` are git-ignored (verified: only `.env.example` is tracked). Render auto-deploys `main` to https://fairsplit-hw7i.onrender.com.

## Rules
- Store money as integers (paise), never floats. Fields are named `*Cents` (e.g. `amountCents`, `shareCents`) but hold paise.
- Balances must always sum to zero.
- Ask before changing the database schema (`prisma/`).

## Maintenance
- At the end of each task, update the Status section of this file to reflect what changed.
- Keep this file under 200 lines. Put long details in separate docs and link to them.
