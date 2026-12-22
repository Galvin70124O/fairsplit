# FairSplit

[![CI](https://github.com/Galvin70124O/fairsplit/actions/workflows/ci.yml/badge.svg)](https://github.com/Galvin70124O/fairsplit/actions/workflows/ci.yml)

Shared expenses for hostel rooms, trips and project teams. Record a bill once, split it the way you agreed, and settle up in a few payments.

Live: https://fairsplit-hw7i.onrender.com

## Features

- **Splitting:** equal, exact amounts, percentages or shares, with any subset of the group and any payer. Every split adds up to the bill exactly. Amounts are integer paise, and a group's balances always sum to zero.
- **Settling up:** suggested payments per group. They are the fewest possible while up to 15 people owe or are owed money; larger groups get a quicker estimate that may include extra payments, and the page doesn't call it the fewest. "Pay via UPI" opens a `upi://pay` link on phones or shows a QR code on desktop. The payer marks a payment as paid (UPI or cash), and the receiver confirms or rejects it. Payment history has status badges.
- **Recurring bills:** tick "Repeats monthly" on rent, mess fees or Wi-Fi. FairSplit adds each month's bill automatically, exactly once, and notifies the group. You can pause, resume or delete a recurring bill from the group page.
- **Invite links:** "Share invite" on the group page sends `/join/<code>` through the phone's share sheet, or through WhatsApp or a copied link on desktop. The link shows the group name and a Join group button. People who aren't signed in create an account (or sign in) first and come straight back to it.
- **Reminders:** on Settle up, "Remind" next to anyone who owes you opens WhatsApp with a friendly message (your UPI ID and a link to the group) and also sends them an in-app reminder, at most once per 24 hours per person.
- **Installable app:** add FairSplit to your home screen and it opens full screen like an app. Phones show a one-time hint (an Install button on Android, the Share → Add to Home Screen steps on iPhone). A small service worker caches only the app's static files, never your data, and shows a "You're offline" page without a connection.
- **Receipt photos:** attach one photo per expense (camera on phones, file picker on desktop). It's shrunk in the browser to about 200 KB and stored in the database. Only people in the split, the payer and the group owner can see it.
- **Groups:** random invite codes, which the owner can regenerate. The owner can also rename or delete the group. Members can leave once they're settled up.
- **Budgets and forecast:** monthly limits per category, with notifications at 80%. A month-end projection counts recurring bills once and projects only variable spending from your daily pace.
- **Insights:** three practical tips on Overview from your own numbers (budgets, categories above your usual, what you owe or are owed). They're rule-based by default; set `AI_PROVIDER` and `AI_API_KEY` to have an AI model write them from the same anonymous summary. Cached for 6 hours, with 5 refreshes a day.
- **Overview:** what you're owed and what you owe across groups, budget use, a 6-month spending chart, recent expenses and balances by group.
- **Expenses:** search and filter by group, category and month, edit or delete (payer or group owner only), with paged lists grouped by month.
- **Profile:** name, UPI ID and password, plus the Sounds and theme settings.
- **Look and feel ("Shared Table"):** a warm paper-and-teal design in light and dark themes, receipt-style expense cards, handoff cards for settling up, a phone tab bar with a raised "+", and Add expense as a bottom sheet on phones. The full spec is in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- **Group insights:** a split ring showing each member's share of the group's spending over the last 3 months, and a fairness level showing who has been fronting the money. Both come from `GET /api/groups/:id/shares`, which totals every expense in the window, including former members.
- **Sounds:** optional click and confirmation sounds made with the Web Audio API (no audio files), with a light vibration on Android. On by default; turn them off on the Profile page.
- **Public pages:** the landing page, `/features` and `/how-it-works`. Signed-in users can still open them, with a "Go to app" button.
- **Try a demo:** the landing page button opens a private sample group without sign-up, through `POST /api/demo`. It takes no input. Each address can start 5 demos an hour (`DEMO_STARTS_PER_HOUR`) and 10 a day (`DEMO_STARTS_PER_DAY`); only demos that actually started count, and a value that isn't a whole number above 0 means the default. After 30 refused attempts in 15 minutes an address is blocked for the rest of that window. Each address can also reset 5 times an hour (fixed). A demo can make 100 changes per 15 minutes (`DEMO_WRITE_LIMIT`), at most 30 workspaces exist at once (`DEMO_MAX_ACTIVE`; 0 turns it off), and each is deleted after 24 hours. Demo users can't join real groups or upload photos.
- **Demo mode for admins:** the Admin page launches the same sample workspace in a new tab, for showing FairSplit to people. Admin demos count towards the 30.

## Stack

React 18 + TypeScript + Vite (recharts, lucide-react, qrcode) · Express 4 + TypeScript (zod, JWT, bcryptjs, helmet, express-rate-limit) · PostgreSQL 16 + Prisma 6 · Vitest + supertest · GitHub Actions · Render (app) + Neon (database).

## Run locally

On Windows PowerShell, use `npm.cmd` instead of `npm`.

1. Copy `.env.example` to `.env`, set `DATABASE_URL` and a long `JWT_SECRET`.
2. Start Postgres (`docker compose up -d postgres`) or point `DATABASE_URL` at an existing database.
3. `npm install`, then `npm run db:generate` and `npx prisma migrate deploy`.
4. Seed: `npm run db:seed` (it creates the expense categories), then optionally `npm run db:demo` for a local demo workspace with six months of realistic data. Rerunning it replaces the previous one. Both create accounts with a public password, so they refuse to run unless `DATABASE_URL` points to `localhost` or `127.0.0.1`.
5. Optional: set `ADMIN_EMAILS` in `.env` to your email to see the Admin page, which can launch per-session demo workspaces.
6. `npm run dev`. The client runs on http://localhost:5173 and the API on http://localhost:4000/health. Vite proxies `/api` to the API, so the login cookie works in dev as it does in production.

### Try it on your phone

Your phone and PC must be on the same Wi-Fi. Find the PC's IP address (`ipconfig`, e.g. `192.168.1.20`), then run the server with `CLIENT_URL=http://192.168.1.20:5173` and the client with `npm run dev -w client -- --host`, and open `http://192.168.1.20:5173` on the phone. Set these as environment variables for that terminal only, never in tracked files. Invite links, sharing and WhatsApp reminders all work this way. Installing to the home screen and the offline page need the production build over HTTPS, so try those on the deployed site.

Local demo logins after `npm run db:demo` (password `password123`): `galvin@example.com` (in every group), plus `arjun`, `priya`, `rahul`, `sneha`, `charan` and `harish` `@example.com`. On the live site there are no shared demo logins: an admin launches a fresh workspace from the Admin page instead. Demo UPI IDs end in `@fairsplit`, which isn't a real bank handle, so no real payment can be made to them.

## Tests

- `npm test`: unit tests for split maths, balances, settlement suggestions, the forecast, invite codes, invite and reminder messages, rate limiting and error responses.
- `npm run test:api`: API integration tests (cookie sessions and CSRF checks, demo tokens, expense permissions, settlement rules, group management and shares, invite links, the 24-hour reminder limit, recurring-bill idempotency, security headers). They need a **disposable** Postgres in `TEST_DATABASE_URL`:

  ```sh
  TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/fairsplit_test npx prisma migrate deploy   # with DATABASE_URL set to the same test URL
  TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/fairsplit_test npm run test:api
  ```

  Without `TEST_DATABASE_URL` they're skipped with a message. They refuse to run if it points at any `*.neon.tech` host or at the same database as `DATABASE_URL`.
- `npm run build`: type-checks and builds the server and client.

CI runs all of the above on every push and pull request to `main`, against a fresh postgres:16 service.

## Deployment

Set `ADMIN_EMAILS` on Render to the admins' emails. Render runs `render.yaml`: `npm install --include=dev && npx prisma generate && npm run build`, then `npx prisma migrate deploy && npm run start -w server`. The Express server also serves `client/dist`. Set `DATABASE_URL` and `JWT_SECRET` in Render's environment; the server refuses to start in production without a `JWT_SECRET` of its own. Never commit `.env`. If the service worker ever causes trouble, set `SW_DISABLED=1` on Render: every browser then removes FairSplit's service worker and its caches on its next page load. Remove the variable to turn it back on.

## Security

Passwords are bcrypt-hashed. Login and register are rate-limited (10 attempts per 15 minutes per IP). Responses send helmet's secure headers, request bodies are capped at 100 kB, and error responses never include stack traces or internal details. Every route checks group membership and ownership on the server. The CSP allows the web app manifest and service worker from the app's own origin only. The service worker never caches `/api` responses or pages, so nothing tied to a session is ever stored.

Sign-in uses a session cookie (`fs_session`, a 30-day JWT) that is httpOnly, SameSite=Lax and Secure over HTTPS, so page scripts can't read it. A second cookie, `fs_signed_in=1`, is readable but holds no secret: it only lets the page skip the "who am I?" check for signed-out visitors. Every state-changing API request must carry `X-Requested-With: fairsplit` and come from the app's own origin (or `CLIENT_URL`); otherwise it is refused with 403. CORS allows credentials from `CLIENT_URL` only.

Demo workspaces opened from the Admin page are the one exception: each runs in its own tab with a Bearer token kept in that tab's sessionStorage. Bearer tokens are accepted for demo users only, and when a request carries one it takes precedence over the cookie, so a demo tab never acts as the admin signed in next to it.
