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
- Tests: `npm test` (Vitest, run from `server/`; covers `server/src/lib/money.test.ts` and `client/src/split.test.ts`).
- Build: `npm run build`.

## Status
- Done: auth, groups (create/join by invite/owner removal/optimized transfers), expenses with equal/exact/percentage/shares/custom splits, dashboard, budget usage, categories, notifications; React UI with light/dark theme.
- Done (2026-10-18): group split editor in `client/src/AddExpense.tsx`. You can pick the payer, tick or untick participants, and use any of the 4 split modes with a live per-person preview (`client/src/split.ts` mirrors `server/src/lib/money.ts`), a "Split evenly" helper and Save disabled until the split is valid. The server's percentage check now compares in hundredths, so decimals like 33.33/33.33/33.34 pass.
- Fixed (2026-10-18): split editor review. Group switches no longer show or submit stale members, personal expenses always save as EQUAL, saving opens the group the expense was saved to, and `calculateSplit` rejects negative or fractional EXACT shares. Client/server split parity is enforced by `client/src/split.test.ts` (run by the server Vitest via `server/vitest.config.ts`, excluded from the client tsc build).
- Partial: Budget creation and recurring-expense management have schema/API groundwork but no UI.
- Not started: recurring-expense scheduler (worker/cron), real OCR for receipts (returns "not configured"), real AI provider (data-based fallback only).
- Fixed (2026-10-15): client build was broken by mismatched parentheses in `.map()` callbacks in `client/src/App.tsx`; `npm run build` now passes.

- Deploy (2026-10-18): database on Neon (`DATABASE_URL` in `.env`, first migration `prisma/migrations/*_init`). Hosting on Render via `render.yaml`: one free web service; in production the Express server also serves `client/dist`, and the client calls same-origin `/api`.
- Git (2026-10-18): private GitHub repo https://github.com/Galvin70124O/fairsplit, branch `main` tracks `origin/main`. `.env`, `node_modules`, `dist` and `*.tsbuildinfo` are git-ignored (verified: only `.env.example` is tracked). Next: create the Render service from `render.yaml`.

## Rules
- Store money as integers (paise), never floats. Fields are named `*Cents` (e.g. `amountCents`, `shareCents`) but hold paise.
- Balances must always sum to zero.
- Ask before changing the database schema (`prisma/`).

## Maintenance
- At the end of each task, update the Status section of this file to reflect what changed.
- Keep this file under 200 lines. Put long details in separate docs and link to them.
