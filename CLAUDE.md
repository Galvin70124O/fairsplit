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
- Tests: `npm test` (Vitest, run from `server/`; covers `server/src/lib/*.test.ts` and `client/src/split.test.ts`).
- Build: `npm run build`.
- Demo data: `npm run db:demo` (after `npm run db:seed`) runs `prisma/demo-seed.ts`. It is idempotent (stable `demo-…` ids, upserts) and fails if any group's balances don't sum to zero. Demo logins, all with password `password123`: galvin@, charan@, harish@, arjun@, priya@, rahul@, sneha@example.com. Galvin is in every group.

## Status
- Done: auth, groups (create/join by invite/owner removal/optimized transfers), expenses with equal/exact/percentage/shares/custom splits, dashboard, budget usage, categories, notifications; React UI with light/dark theme.
- Done (2026-10-18): group split editor in `client/src/AddExpense.tsx`. You can pick the payer, tick or untick participants, and use any of the 4 split modes with a live per-person preview (`client/src/split.ts` mirrors `server/src/lib/money.ts`), a "Split evenly" helper and Save disabled until the split is valid. The server's percentage check now compares in hundredths, so decimals like 33.33/33.33/33.34 pass.
- Fixed (2026-10-18): split editor review. Group switches no longer show or submit stale members, personal expenses always save as EQUAL, saving opens the group the expense was saved to, and `calculateSplit` rejects negative or fractional EXACT shares. Client/server split parity is enforced by `client/src/split.test.ts` (run by the server Vitest via `server/vitest.config.ts`, excluded from the client tsc build).
- Done (2026-10-18): professional redesign. Light theme by default; dark is an opt-in neutral grey from the avatar menu (`fairsplit_theme_v3`). System UI font, one brand teal (#0f766e), tokens in `client/src/styles.css`, split-circle logo (`LogoMark` in `ui.tsx`, also the favicon). Top header nav (no sidebar), 4-item tab bar on phones. Overview, Groups, Expenses (filters), Budgets and Notifications are tables. The group page has sections. Add/Edit has a form plus a summary panel. The public landing page is at `/` (`pages/Landing.tsx`), with sign-in at `/signin` and `/register`. The Overview owed/owe figures come from per-group balances.
- Fixed (2026-10-18): the restyle review brought `--muted` (both themes), the light `--accent`/`--pos` (now emerald-700) and the avatar initials to WCAG AA contrast (>= 4.5:1). The add-expense form rows are balanced (Description full width, Amount + Date paired). Every page was checked at 1280px and 375px in dark and light with no console errors.
- Fixed (2026-10-18): the Dashboard "Budget left" figure used a local-time month start and missed budgets (stored at UTC month start) on non-UTC machines. The add-expense form overflowed its card at 375px. Logging out now resets the page and selected group. Each page was checked at 1280px and 375px in light and dark mode with no console errors.
- Done (2026-10-18): settle-up. `Settlement` has status PENDING/CONFIRMED/REJECTED, method UPI/CASH, reference and confirmedAt (migration `settlement_status`). Balances come from `groupBalances()` in `money.ts`: expenses plus CONFIRMED settlements, before `optimizeSettlements`. The payer marks a payment, the receiver confirms or rejects it, and the payer can cancel it while it is pending (routes in `groups.ts` and `routes/settlements.ts`). Each step notifies the other person (type `SETTLEMENT_REMINDER`).
- Done (2026-10-18): edit/delete expenses (`PUT`/`DELETE /api/expenses/:id`, payer or group owner only; one shared `parseExpense()`). Edit reuses `AddExpense` with `expenseId`. Stored `ExpenseParticipant.value` is paise for EXACT and hundredths for PERCENTAGE/SHARES (the Int column used to truncate 33.33 to 33); `editValues()` in `split.ts` rebuilds the form, including from older rows.
- Done (2026-10-19): dashboard forecast. `GET /api/dashboard/trend` returns 6 UTC months of my share plus `forecastMonth()` (`server/src/lib/forecast.ts`, pure). Recurring bills (description, ignoring case, month names and years, also seen in at least 2 of the previous 3 months) count once: paid ones as paid, unpaid ones at their latest amount. Only variable spending is projected from the daily pace, blended with the 3-month variable average before day 7. The result includes the breakdown and the method text. Overview's budget figure is the Budgets data (budgeted categories only). Group and Expenses lists are paged 15 at a time (`take`/`skip` on `GET /groups/:id` and `GET /expenses`) with month headings; balances still use all expenses.
- Done (2026-10-18): polish. Reusable `Modal` (Esc, focus trap, bottom sheet on phones), toasts (`client/src/toast.tsx`), skeleton loaders, `:focus-visible` ring.
- Fixed (2026-10-18): Express 4 ignored rejected promises, so any thrown error in an async route crashed the API. All routers use `createRouter()` (`server/src/lib/router.ts`), and `HttpError` sets the response status.
- Demo data (2026-10-19): the Neon DB holds the demo dataset. Room 214 has 6 months of rent, mess, utilities and casual expenses, 12 confirmed UPI payments and 1 pending payment to Galvin. Goa Trip – Sept is fully settled. CSE Project Team has project costs. Galvin's October budgets show Food at 85% and Entertainment over. A separate user `galvin@gmail.com` (not demo data) also exists.
- Partial: recurring-expense management has schema/API groundwork but no UI. Groups can't be deleted yet.
- Not started: recurring-expense scheduler (worker/cron), real OCR for receipts (returns "not configured"), real AI provider (data-based fallback only).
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
