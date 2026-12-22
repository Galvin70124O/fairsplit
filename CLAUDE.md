# FairSplit
Budget-aware expense manager for hostel students (college project). Live at https://fairsplit-hw7i.onrender.com.

This file holds only what is true now:
- [README.md](README.md): features, settings and deployment
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md): the look
- [docs/DECISIONS.md](docs/DECISIONS.md): the reasons
- [docs/HISTORY.md](docs/HISTORY.md): what was built, and when

## Stack
- npm workspaces: `client/` (React 18, TypeScript, Vite, recharts) and `server/` (Express 4, TypeScript ESM, zod, JWT, bcryptjs).
- PostgreSQL 16 with Prisma 6.
- Hosting: one Render service for the API and `client/dist`, with the database on Neon.

## Run and test
- On Windows PowerShell use `npm.cmd` and `npx.cmd`.
- Setup: copy `.env.example` to `.env`, set `DATABASE_URL` (local Postgres) and `JWT_SECRET`, then `docker compose up -d postgres`, `npm install`, `npm run db:generate`, `npx prisma migrate deploy`, `npm run db:seed`.
- `npm run dev`: app on http://localhost:5173, API on http://localhost:4000 (Vite proxies `/api`).
- `npm test`: unit tests, server and client.
- `npm run test:api`: API tests against `TEST_DATABASE_URL`; skipped without it.
- `npm run build`: type-checks and builds both.
- CI runs both test suites and the build on pull requests and pushes to `main`.

## Folder map
- `client/src/pages/`: one file per screen. Shared pieces are in `ui.tsx`, requests in `api.ts`, tokens in `styles.css`.
- `client/public/`: service worker, manifest, theme script, icons.
- `server/src/routes/`: API endpoints. `middleware/`: sign-in, CSRF, rate limits, errors. `lib/`: money, sessions, recurring bills, demos, insights.
- `server/test/`: API tests and their database guard.
- `prisma/`: schema, migrations, seeds.

## Rules

### Money
- Store whole paise, never floats. Fields are named `*Cents` but hold paise.
- Group balances always sum to zero. Only CONFIRMED settlements count, and only the receiver confirms or rejects one.
- Leaving or being removed from a group needs a zero balance and no pending payment.
- Recurring bills run on days 1-28. The unique `(recurringExpenseId, recurringPeriod)` index stops duplicates: keep it.
- `client/src/split.ts` mirrors `server/src/lib/money.ts`: change both.
- `ExpenseParticipant.value` is paise for EXACT and hundredths for PERCENTAGE and SHARES.
- Say "fewest payments" only when the API returns `exact: true` (up to 15 people with open balances).
- Months are UTC.

### Database
- Never run tests against Neon. The guard refuses `*.neon.tech` and the `DATABASE_URL` database, but check the URL yourself.
- `db:seed` and `db:demo` run only against `localhost` or `127.0.0.1`: they create accounts with a public password.
- Ask before changing the schema.

### Security
- Real users sign in with the httpOnly `fs_session` cookie. Never put a login token in localStorage. In production the server won't start without its own `JWT_SECRET`.
- Bearer tokens are for demo users only. Demo tokens fail as cookies and once expired, and `/#demo=` links work only in a tab the site opened.
- Admins come from `ADMIN_EMAILS`, never demo users. Admin routes answer 404 to everyone else.
- `/api` writes without a Bearer token need `X-Requested-With: fairsplit` and our own origin (`middleware/csrf.ts`).
- Create routers with `createRouter()`: Express 4 doesn't catch async errors. Throw `HttpError` for expected failures, and never send internal details.
- Check membership on the server. Only the payer or the group owner edits an expense or its receipt.
- Read numeric limits with `wholeNumber()` (`lib/env.ts`): invalid values warn and use the default.
- Rate limits use `visitorKey()`, not `req.ip`. It trusts `cf-connecting-ip` only on Render. Login and register: 10 tries per 15 minutes.
- Receipts: 400 KB at most, with the type read from the bytes.
- Insights use my numbers only: no descriptions, group names or other people's details.

### Demo
- `POST /api/demo` takes no input. Demos last 24 hours.
- Per visitor: 5 starts an hour (`DEMO_STARTS_PER_HOUR`), 10 a day (`DEMO_STARTS_PER_DAY`), one build at a time, 30 refused tries and 100 writes (`DEMO_WRITE_LIMIT`) per 15 minutes, 5 resets an hour. Only demos that were built count as starts.
- Overall: 30 active (`DEMO_MAX_ACTIVE`; 0 turns the demo off), 3 building at once.
- Demo users can't join groups, upload receipts, or change their password or UPI ID. Real users can't join demo groups.

### Design
- Use the tokens in `client/src/styles.css`, not new colours or radii.
- Text is at least 4.5:1 on `--bg` and `--panel`. Saffron and stone text use the `-ink` tokens.
- Colour is never the only signal.
- Light is the default theme. Check changes at 375 and 1280 px in both themes.

## Gotchas
- **Treat `DATABASE_URL` in `.env` as the live Neon database.** `npm run dev` uses it, and so does `db:migrate`, which has no guard: point it at local Postgres first.
- **Merging to `main` deploys** and runs migrations on the live database.
- The GitHub repo is public: never commit secrets or real people's details.
- A new database has no categories until `db:seed` runs or a demo is built.
- Rate limits and the insights cache are in memory: one server only, and a restart clears them.
- The Content Security Policy blocks inline scripts and `blob:` images; use files and `data:` URLs.
- The service worker must never cache `/api` or pages. If it misbehaves, set `SW_DISABLED=1` on Render.
- Deleting a group must delete its expenses too, or they become personal ones.
- Pages that show totals reload through `useOnExpenseSaved`.

## Maintenance
- After each task, add a dated entry at the end of [docs/HISTORY.md](docs/HISTORY.md), and new choices to [docs/DECISIONS.md](docs/DECISIONS.md).
- Edit this file only when a rule changes. Keep it under 900 words.
