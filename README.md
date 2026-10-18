# FairSplit

[![CI](https://github.com/Galvin70124O/fairsplit/actions/workflows/ci.yml/badge.svg)](https://github.com/Galvin70124O/fairsplit/actions/workflows/ci.yml)

FairSplit is a full-stack expense-sharing and budget intelligence app: secure accounts, groups, validated splits, settlement optimization, budgets, notifications, receipt/OCR and AI integration boundaries.

## Stack

React + TypeScript + Vite frontend; Express + TypeScript API; PostgreSQL + Prisma; JWT/bcrypt authentication; Vitest business-logic coverage. Monetary values are stored as integer paise (`amountCents`) so calculations do not use floating-point currency values.

## Run locally

1. Copy `.env.example` to `.env` and set a long `JWT_SECRET`.
2. Start Postgres: `docker compose up -d postgres` (or point `DATABASE_URL` at an existing PostgreSQL database).
3. Install dependencies: `npm.cmd install` on Windows PowerShell (or `npm install` elsewhere).
4. Generate and migrate: `npm run db:generate`, then `npm run db:migrate -- --name init`.
5. Optional development data: `npm run db:seed`. Demo password: `password123`.
6. Start both services: `npm run dev`. Client: http://localhost:5173; API: http://localhost:4000/health.

Validation/build: `npm test` and `npm run build`.

## Database design

`User`, `Group`, and `GroupMember` enforce membership. An `Expense` has a payer, category and relational `ExpenseParticipant` rows for each owed share. `Settlement` stores payment records; optimized settlement transfers are calculated from the ledger. `Budget` is unique per user/category/month. `RecurringExpense` contains scheduler-ready frequency and next-run fields. `Notification` is per-user. Categories are reusable rather than embedded strings.

## Features and routes

- Auth: register, login, current user, protected API routes (`/api/auth`).
- Groups: create, join by invite, list/detail, owner-only removal, optimized transfers (`/api/groups`).
- Expenses: filtered history plus server-authorized, validated creation (`/api/expenses`). Equal, exact, percentage, shares and custom split logic validates exact totals and rounding.
- Dashboard and budget usage/affordability (`/api/dashboard`, `/api/budgets`).
- Categories, notifications, receipt placeholder, and AI fallback are exposed under `/api`.
- Responsive light/dark React UI includes login, dashboard, groups, expenses, add expense, budgets, notifications and AI/receipt interface.

## Production deployment

Set `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, and `PORT` in your provider’s encrypted environment variables. Run `npm run build`, apply `npx prisma migrate deploy`, then `npm run start -w server`; serve `client/dist` through a static host/CDN. Configure CORS with the deployed client URL. Never commit `.env`.

## Extension boundaries / limitations

The UI currently creates personal expenses; the server fully supports multi-member group participants but the detailed group-member split editor is an intended next UI increment. Budget creation and recurring-expense management schemas/APIs are intentionally ready for the same treatment. The recurring scheduler should invoke due records from a worker/cron service. Receipt uploads return a truthful “not configured” response until an OCR provider is connected. AI uses an environment-keyed provider boundary and a data-based fallback; no provider or key is fabricated.
