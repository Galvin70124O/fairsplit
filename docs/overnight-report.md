# Overnight report (2026-10-29)

## Summary

| Branch | Status | Ready to merge? | Tests (unit / API / build) | Schema |
|---|---|---|---|---|
| `real-use` (+ kill switch) | **Merged into main** (`c0eccbc`) and live on Render | done | 47 / 46 / OK | none |
| `ownership` | Pushed, not merged | **Yes** | 47 / 50 / OK | none |
| `receipts` | Pushed, not merged | **Yes, after one real-iPhone try if you can** | 50 / 53 / OK | **adds `Receipt` table** (migration runs on Neon when Render deploys) |
| `insights` | Pushed, not merged | **Yes** (works with no key; AI stays off) | 58 / 51 / OK | none |

All API tests ran against a throwaway local Postgres, never Neon. Every branch was clicked through in Chrome at 375px and 1280px, light and dark, with no console errors.

**Risky bits**
- `receipts` adds a database table. It's additive (nothing existing changes), but it's the only schema change. Photos use Neon storage: about 150 KB each, so roughly 6,000 photos per 1 GB; the Admin page shows usage.
- `receipts` on iPhone uses the JPEG path (Safari can't make WebP). It's the same code, but untested on a real device.
- `insights` keeps its 6-hour cache and refresh counter in memory, so a Render restart resets them (harmless). The AI provider has only been tested against a fake.
- Merge conflicts: each branch merges cleanly onto today's main on its own. Merging a second one conflicts in CLAUDE.md's Status list. Merging `insights` after `receipts` also conflicts in `server/src/routes/meta.ts`, `client/src/styles.css` and `server/test/api.api.test.ts`, because both add or remove things at the same spot. In every case the fix is "keep both". I checked this with a dry run, and I'll resolve them and re-run all tests as part of the merge.
- Live phone checks for the merged `real-use` work are listed in section 0 ("Left for you").

**Messages to send me to merge (one at a time, in this order is easiest)**
1. `Merge the ownership branch into main: resolve conflicts, run npm test, npm run test:api (local Postgres, never Neon) and npm run build, push main, then check the live site after Render deploys.`
2. `Merge the receipts branch into main the same way, and after Render deploys check that the receipts migration applied and a photo uploads on the live site.`
3. `Merge the insights branch into main the same way. Keep AI off for now.` (Later, to switch AI on: set `AI_PROVIDER=groq` and `AI_API_KEY` on Render; see section 3 for the free-tier options.)

To skip a branch, just don't send its message. Nothing on main depends on the unmerged branches.

---

## 0. real-use: kill switch, merge and live check

**Done**
- Service-worker kill switch: with `SW_DISABLED=1` on the server, `/sw.js` serves a tiny worker that deletes every `fairsplit-*` cache and unregisters itself, and `GET /api/pwa` (public, no DB) answers `{serviceWorker:false}`, so the app also unregisters and clears caches on load. Documented in CLAUDE.md (deploy notes), README and `.env.example`.
- Updates on every deploy: `vite.config.ts` stamps `dist/sw.js` with `RENDER_GIT_COMMIT` (else the build time). skipWaiting + clients.claim take over at once, activate deletes every other `fairsplit-*` cache, registration uses `updateViaCache: "none"`, and `/sw.js` is served `no-cache`.
- Committed `docs/improvement-prompts.md`.
- Merged `real-use` into `main` (merge commit `c0eccbc`) and pushed.

**Checked in Chrome (local production build)**
- Install → rebuild → reload: the new worker took over and the old cache was gone.
- Switch on: no registrations and no caches, both with the app's check and with the app's `/api/pwa` call blocked (the worker's own update check alone removes it).

**Decisions**
- The kill worker has no fetch handler, and it doesn't reload open tabs, so nobody loses a half-typed expense. Pages simply stop being controlled.
- The env var is read per request, so changing it on Render (which restarts the service) is enough.

**Tests:** `npm test` 47 passed (also without a client build, as in CI); `npm run test:api` 46 passed (local embedded Postgres); `npm run build` OK.

**Live check (https://fairsplit-hw7i.onrender.com, after Render deployed `c0eccbc`)**
- `/api/health` → `{"ok":true}`; `/api/pwa` → `{"serviceWorker":true}`.
- Manifest 200 `application/manifest+json`; `/sw.js` 200 JavaScript, `no-cache`, version `c0eccbc326ad`; icons and `offline.html` 200. CSP includes `manifest-src 'self'; worker-src 'self'`.
- Real Chrome (fresh profile, 375px): no CSP or console errors, no manifest errors, no installability errors, worker registered and controlling the page, cache `fairsplit-static-c0eccbc326ad`. (Chrome logs an informational "Banner not shown: preventDefault() called": that's intended, our own hint replaces Chrome's mini-banner.)
- `/join/BADCODE123` signed out → Create account with the invite note; the invite API answers 401 without a session. The "This invite link doesn't work any more" message appears after signing in. I checked that locally (not on the live site, to avoid creating an account in Neon), so it's on the phone checklist.

**Left for you (on your phone, live site)**
1. Android Chrome: open the site, sign in, wait for "Add FairSplit to your home screen" → Install → it opens full screen from the home screen.
2. iPhone Safari: the hint shows the Share → Add to Home Screen steps; do them.
3. Open `https://fairsplit-hw7i.onrender.com/join/BADCODE123` while signed in → "Can't open this invite".
4. Group page → Share invite → the share sheet opens with "Join our FairSplit group '…': …/join/…". Send it to a friend; they register and land on Join group.
5. Settle up → Remind next to someone who owes you → WhatsApp opens with the message. Press again → "Reminder sent", and they get only one in-app reminder.
6. Turn on airplane mode and open the installed app → "You're offline".

---

## 1. ownership: group ownership transfer (prompt 2)

Branch `ownership` (from main `c0eccbc`), pushed, **not merged**. No migration.

**Done**
- `POST /api/groups/:id/owner {userId, confirmName}`: only the current owner (others 403, non-members 404), only to a current member (400), only with the exact group name (400). One transaction moves `Group.ownerId` and the member roles; the new owner gets a notification; the old owner stays as a normal member.
- Every owner-only action already checks `Group.ownerId`, so rename, invite code, delete, removing members, and editing or deleting others' expenses and recurring bills follow the new owner at once (covered by tests).
- UI: Group settings has a new "Transfer ownership" section (pick a member, type the group name). The owner now also sees "Leave group"; it explains they need to hand over first and has a "Transfer ownership first" button that opens settings at that section. If they're the only member, it points them to delete the group instead.

**Decisions**
- No migration: `Group.ownerId` already existed. I also update `GroupMember.role` so the "Owner" labels stay right.
- Racing transfers: the update only applies while the caller is still the owner, so a second simultaneous transfer gets 409 instead of a split state.
- Demo isolation needs nothing extra: the new owner must already be in the group, and demo groups only contain demo users (tested).
- Side effect: member colours put the owner first, so a group's colours reshuffle once after a transfer. I left it, since changing the ordering would change colours in every existing group.

**Tests:** API tests 50 passed (4 new: 403/400 rules; every owner-only action follows the new owner and the old one can't; racing transfers; demo isolation). Unit tests 47 passed. Build OK. Clicked through in Chrome at 1280px and 375px, light and dark: no console errors, no horizontal scroll.

**Left:** nothing known. Try it on the live site after merging.

---

## 2. receipts: receipt photos (prompt 3)

Branch `receipts` (from main `c0eccbc`, not from ownership), pushed, **not merged**. **Includes a migration** (`prisma/migrations/20261028211808_receipts`). It only adds a new `Receipt` table and changes nothing existing. Render's start command runs `prisma migrate deploy`, so merging applies it to Neon automatically.

**Done**
- `Receipt` table (expenseId unique, mimeType, size, data, createdAt), deleted along with its expense (so group deletes and demo cleanup remove photos too).
- `PUT /api/expenses/:id/receipt` (raw image body, 400 KB cap), `GET` (the image), `DELETE`. The type is read from the file's bytes (JPEG, PNG or WebP; anything else 415), never the name or header. Replace/remove: payer or group owner. View: people in the split, the payer, the group owner (others 404).
- Add/Edit expense: "Take photo" + "Choose photo" on phones, "Attach receipt" on desktop. Photos are shrunk in the browser to at most 1280px and about 200 KB (WebP, or JPEG where WebP can't be encoded) and uploaded right after the expense saves. Edit shows the saved photo with Replace and Remove.
- A receipt icon on expenses with a photo opens it in the Modal (group page, Expenses, Overview).
- Removed the old `/api/receipts` "not configured" stub.
- Admin page: "Receipt photos: N using X MB, Y% of Neon's 1 GB free storage".

**Decisions**
- Max upload 400 KB on the server (twice the 200 KB target) so a slightly-over photo still works. Real camera photos came out at 84–173 KB in testing (a 33 MB noisy 4032×3024 photo → 167 KB).
- The payer can always view their own receipt, even if they're not in the split (the prompt said split or owner; locking the payer out of their own photo seemed wrong).
- Only the payer or group owner sees the attach controls (that's who the server allows). Others see "Only <payer> or the group owner can attach a receipt." This avoids saving an expense and then failing the upload.
- If the upload fails after the expense saved, the expense stays and the toast says the photo didn't upload.
- On phones there are two buttons ("Take photo" opens the camera directly, "Choose photo" the gallery), because many receipts are UPI screenshots, not camera shots.
- Photos load as `data:` URLs through the API, so demo tabs work and the CSP doesn't need `blob:`.
- Admin storage counts all receipts, including demo ones, because they all use Neon's storage.

**Tests:** API tests 53 passed (7 new: bytes decide the type; 415/400/413; who can replace/remove; who can view; delete and cascade incl. group delete; admin stats; stub gone). Unit tests 50 passed (`sniffImage`, `fitWithin`). Build OK. Chrome at 1280px and 375px, light and dark: attach → save → icon → photo; friend can view; non-payer sees the explanation; no console errors. I fixed a layout bug where the ⋯ menu wrapped under the new icon on group-page cards.

**Risky / left**
- Not tested on a real iPhone: Safari can't encode WebP, so the JPEG path runs there. It's the same code with a different type, but worth one real try.
- Neon free tier: at ~150 KB per photo, 1 GB holds roughly 6,000 photos. Keep an eye on the Admin line.
- Merge conflict to expect: `ownership` and `receipts` both edit the same "Not started" line in CLAUDE.md, and both add tests to `server/test/api.api.test.ts` (different places). Whichever merges second needs that one CLAUDE.md line resolved; I can do it when you say merge.

---

## 3. insights: spending tips on Overview (prompt 4, with your change)

Branch `insights` (from main `c0eccbc`), pushed, **not merged**. No schema change. **Works fully with no API key**; the AI provider is built but switched off.

**Done**
- Anonymous summary of MY data only: categories this month vs my 3-month average, my budgets, recurring bills (category + my share + day), what I owe and am owed in total. Leaves out descriptions, notes, group names, and every other person's name, email and id. The API test plants a friend's name in the expense description, notes, group name and recurring-bill name, then checks none of it (or any "@") reaches the summary.
- Rule-based tips (always 3, whole rupees, labelled "Based on your numbers"). They cover budgets over or near the limit, categories well above the usual pace, money owed either way, fixed bills, "set a budget", and generic hostel tips as filler. On a demo workspace they read: "You're ₹350 over your Entertainment budget… / You've used 85% of your Food budget with 4 days to go. About ₹220 a day keeps you inside it. / Projects is 194% above your usual pace…".
- Pluggable provider: one OpenAI-style chat implementation with presets for **groq, gemini, openrouter, mistral, openai** (or any compatible API via `AI_BASE_URL`). It's used only when both `AI_PROVIDER` and `AI_API_KEY` are set; any error, timeout (10 s) or malformed reply falls back to the rules. Only the summary JSON is sent.
- Cache: 6 hours per user. Refresh: 5 per rolling 24 hours per user (429 after; the button disables).
- UI: an "Insights" card at the top of Overview's side column with Refresh. The `/api/assistant` stub and the unused `OPENAI_API_KEY` in `.env.example` are gone; `.env.example` lists the `AI_*` settings.

**Decisions**
- No schema change, so the cache and refresh counter live in memory. FairSplit runs as one Render instance; a restart (e.g. after the free tier sleeps) clears them, which at worst means one extra generation per user.
- One OpenAI-compatible implementation instead of one per vendor: Groq, Gemini, OpenRouter, Mistral and OpenAI all accept the same request, so switching later is an env-var change.
- Group names are left out of the summary too (they can contain names, e.g. "Rahul's birthday trip").

**Free-tier options for you to choose from (please check the provider's console before relying on these numbers; the sources I found are mostly third-party and disagree)**

| Provider (`AI_PROVIDER`) | Free tier | If you go over / pay | Notes |
|---|---|---|---|
| **groq** (default model `llama-3.1-8b-instant`) | Per model, per organisation. Reported: ~30 requests/min and ~14,400 requests/day for Llama 3.1 8B; ~1,000/day for bigger models (Llama 3.3 70B, GPT-OSS). | Free requests just get rate-limited (429). Paid "Developer" plan is pay-per-token and cheap for small models. | Very fast. Our usage is tiny: at most 5 refreshes + 4 cache misses per user per day. |
| **gemini** (default `gemini-2.5-flash-lite`) | Flash/Flash-Lite only (Pro is paid-only since April 2026). Reports range from ~100 to ~1,500 requests/day; Google no longer publishes a fixed table, so check AI Studio. | Paid tier reported at about $0.30 / $2.50 per million input/output tokens for 2.5 Flash; spend caps exist. | **On the free tier Google may use prompts to improve its models and humans may read them.** Our summary is anonymous, but keep it in mind. |
| **openrouter** (default `meta-llama/llama-3.3-70b-instruct:free`) | `:free` models: 20 requests/min; 50 requests/day until you've bought $10 of credits at least once, then 1,000/day. | Paid models are per token; a negative balance blocks even free models. | Free model names change; set `AI_MODEL` to a current one. |
| **mistral** | "Experiment" free plan with low rate limits (from memory, not re-checked tonight). | Pay per token. | Needs phone verification. |
| **openai** | No free tier. | Pay per token (small models cost cents per thousand calls). | Only if you want to pay. |

My suggestion: **Groq** (`AI_PROVIDER=groq`, key from console.groq.com). It has the most generous free limits for this use and doesn't train on API data by default. To turn it on, set `AI_PROVIDER=groq` and `AI_API_KEY=…` on Render; nothing else changes.

Sources: [Gemini pricing changes (agentdeals.dev)](https://agentdeals.dev/gemini-api-pricing-changes), [Gemini free-tier limits (tinkerllm.com)](https://tinkerllm.com/blog/gemini-api-free-tier-limits-rate-quotas/), [Gemini API pricing 2026 (geotoolbox.ai)](https://geotoolbox.ai/blog/gemini-api-pricing.md), [Groq pricing (eesel.ai)](https://eesel.ai/blog/groq-pricing), [Groq free tier (benchlm.ai)](https://benchlm.ai/free-tier/groq), [Groq community: free tier limits](https://community.groq.com/t/is-there-a-free-tier-and-what-are-its-limits/790), [OpenRouter free tier (truefoundry.com)](https://www.truefoundry.com/es/blog/openrouter-rate-limits-your-free-tier-depends-on-what-youve-already-paid), [Free LLM API comparison 2026 (novita.ai)](https://blogs.novita.ai/free-llm-api-comparison-2026/).

**Tests:** unit tests 58 passed (11 new for insights: rules, provider on/off, request shape and parsing with a fake fetch, cache, refresh limit, fallback, all with a fake provider and clock). API tests 51 passed (5 new: privacy of the summary, rules with no key, fallback when the provider is unreachable, 429 after 5 refreshes, stub gone). Build OK. Chrome with a demo workspace at 1280px and 375px, light and dark: card renders, Refresh works until disabled, no console errors.

**Left / risky**
- The real provider call has only been tested against a fake: no API key was used tonight, as asked. When you add a key, check one refresh on the live site.
- Preset model names (e.g. the OpenRouter `:free` one) change over time; `AI_MODEL` overrides them.
- Merge conflicts to expect: `insights` and `receipts` both edit the same long line in `server/src/routes/meta.ts` (each removes a different stub), and all three branches edit CLAUDE.md's "Not started" line. These are easy to resolve; I'll handle them when you say merge.
