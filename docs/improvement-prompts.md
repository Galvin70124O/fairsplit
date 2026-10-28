# FairSplit: improvement prompts (real users)

Run one at a time, each in a fresh Claude Code chat. Each works on its own branch; merge only after you've tried it.
Order: 1 → 2 → 3 → 4. Prompts 2 and 3 change the database schema; that approval is given in the prompt.

---

## 1. Real-use basics: install as an app, WhatsApp invites and reminders

```
Read CLAUDE.md first. Work on a branch "real-use". Real hostel friends now use FairSplit on phones, so keep everything working for them. No Prisma schema change.

1. Installable app (PWA):
   - Add a web app manifest (name FairSplit, short_name FairSplit, theme/background from the Shared Table palette, display standalone, start_url "/") and PNG icons (192, 512, maskable) generated from the split-circle logo.
   - Add a small service worker that caches ONLY the built static assets (hashed JS/CSS, fonts, icons). Never cache /api or anything with a session. index.html is network-first so new deploys load right away; when offline, show a simple "You're offline" page.
   - On phones, show a one-time, dismissible "Add FairSplit to your home screen" hint (use beforeinstallprompt on Android; on iPhone show the Share → Add to Home Screen steps). Remember dismissal in localStorage.
   - Make sure helmet's CSP allows the manifest and the service worker.
2. Invite link:
   - Add a route /join/<inviteCode>. Signed in: show the group name and a "Join group" button. Signed out: send them to register/sign in, then bring them back to the join page.
   - On the group page, next to the invite code, add "Share invite": on phones use the native share sheet; otherwise "Share on WhatsApp" (https://wa.me/?text=...) and "Copy link". Message: "Join our FairSplit group '<name>': <link>".
3. Remind on WhatsApp:
   - On Settle up, for each suggested payment where someone owes YOU, add a "Remind" button that opens WhatsApp (wa.me/?text=...) with a friendly prefilled message: "Hey <name>, gentle nudge from FairSplit: you owe me ₹X for <group>. Pay via UPI to <my UPI ID> or open <link to the group>." Leave out the UPI part if I haven't set one.
   - Also create the existing in-app SETTLEMENT_REMINDER notification for them, at most once per 24 hours per person (say "Reminder sent" if pressed again sooner).
4. Tests for the join route (valid, invalid, already a member, demo isolation) and the reminder rate limit. Run npm test, npm run test:api and npm run build. Check at 375px and 1280px, light and dark, no console errors, and check the app installs in Chrome (Lighthouse "installable").
5. Update CLAUDE.md and README, commit in small steps, push the branch and tell me how to try it on my phone. Don't merge until I say so.
```

---

## 2. Group ownership transfer

```
Read CLAUDE.md first. Work on a branch "ownership". You may add a migration if needed (I approve this schema change), but prefer none: Group.ownerId already exists.

- In Group settings, the owner gets "Transfer ownership": pick another current member, confirm by typing the group name. The new owner gets a notification; the old owner stays a normal member.
- When the owner tries to leave, offer "Transfer ownership first" instead of just blocking.
- Only the current owner can transfer; demo groups follow the same isolation rules as everything else.
- Make sure every owner-only action (rename, invite code, delete, remove member, editing others' expenses) follows the new owner straight away.
- API tests: non-owner gets 403, transfer to a non-member gets 400, the new owner can rename and the old one can't. Run all tests and the build, update CLAUDE.md, push the branch, and don't merge until I say so.
```

---

## 3. Receipt photos

```
Read CLAUDE.md first. Work on a branch "receipts". I approve adding a Receipt table with a migration.

- On Add/Edit expense, add "Attach receipt" (camera on phones, file picker on desktop). Resize and compress in the browser to at most 1280px and ~200 KB JPEG/WebP before upload; max 1 photo per expense.
- Store it in Postgres (Neon) as bytes in a new Receipt table (expenseId unique, mimeType, size, data, createdAt) so there's no extra paid service. Render's disk is wiped on deploy, so never store files on disk.
- Upload endpoint with a size limit and real image-type checking (check the bytes, not just the name). Only people in the expense's split (or the group owner) can view it; only the payer or group owner can replace or remove it. Deleting the expense deletes the receipt.
- Show a small receipt icon on expenses that have one; tapping opens the photo in the Modal.
- Remove the old /api/receipts "not configured" stub (or turn it into this). OCR is NOT part of this task.
- Tests: upload/view permissions, size and type limits, cascade on delete. Keep an eye on Neon's 1 GB free storage: add a line to the Admin stats showing total receipt storage. Run all tests and the build, update CLAUDE.md, push the branch, don't merge until I say so.
```

---

## 4. AI spending insights

```
Read CLAUDE.md first. Work on a branch "insights". No schema change unless you ask me first.

- Replace the stub /api/assistant in server/src/routes/meta.ts with a real "Insights" feature.
- The server builds a small, anonymous summary of MY data only (this month vs last 3 months by category, budgets, recurring bills, what I owe/am owed, no names or emails of other people) and asks an AI model for 3 short, practical tips in plain English (student, hostel, ₹). Never send other users' personal data.
- Make the provider pluggable via env vars (AI_PROVIDER, AI_API_KEY, AI_MODEL) and implement one provider. Tell me which providers have a free tier I can use and what it costs if I go over, before choosing.
- If no key is set or the call fails, fall back to rule-based tips computed from the same summary (e.g. "Food is 40% above your usual"), clearly labelled "Based on your numbers".
- Cache each user's insights for 6 hours and rate-limit refreshes (e.g. 5 per day) so costs stay tiny.
- UI: an "Insights" card on Overview with the 3 tips and a "Refresh" button.
- Tests with a fake provider: the summary contains no other users' names or emails, the fallback works, the cache and rate limit work. Run all tests and the build, update CLAUDE.md, push the branch, don't merge until I say so.
```
