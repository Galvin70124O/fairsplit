# FairSplit: next Claude Code prompts

Run them in order, in a fresh Claude Code chat in VS Code, with the `rm` folder open.
Prompt 1 goes to `main` and deploys. Prompt 2 works on a branch, so the live app stays as it is until you approve the new UI.

---

## Prompt 1: secure cookie login + commit

```
Task: move FairSplit's login from a JWT in localStorage to an httpOnly cookie, add CSRF protection, then commit and push. Read CLAUDE.md first and follow its Rules. No Prisma schema change should be needed. If you think one is, stop and ask me.

Current state:
- server/src/lib/token.ts signs a 7-day JWT. server/src/middleware/auth.ts reads it from the "Authorization: Bearer" header.
- client/src/api.ts keeps the token in localStorage ("fairsplit_token"), and pages/Auth.tsx also writes it directly. Demo sessions keep their token in sessionStorage ("fairsplit_demo_token"), so a demo opens in its own tab while the admin tab stays signed in. This must keep working.
- Dev: the client calls http://localhost:4000/api directly and CORS allows CLIENT_URL. Prod: Express serves client/dist on Render (same origin), and "trust proxy" is already set.

Do:
1. Server: add cookie-parser. On login and register, set cookie "fs_session" = the JWT with httpOnly, secure in production, sameSite "lax", path "/", maxAge 7 days. For normal users, stop returning the token in the JSON body (return the user only). Add POST /api/auth/logout to clear the cookie, and GET /api/auth/me if it doesn't exist.
2. requireAuth: read the cookie first. Fall back to the Bearer header ONLY for demo users (isDemo), so per-tab demo mode keeps working. A real user's JWT sent as Bearer must get 401.
3. CSRF: every non-GET/HEAD/OPTIONS /api request authenticated by the cookie must carry the header "X-Requested-With: fairsplit", and its Origin (or Referer) must match the allowed origin. Otherwise return 403. Bearer-authenticated demo requests are exempt because no cookie is involved. Login and register also need the header.
4. CORS: credentials true, with the exact CLIENT_URL origin. Add a Vite dev proxy (/api -> http://localhost:4000) and make the client use same-origin "/api" in dev too, so dev behaves like prod.
5. Client: api() sends credentials "include" and the X-Requested-With header. Remove all localStorage token code (api.ts, Auth.tsx) and run localStorage.removeItem("fairsplit_token") once on startup to clean up old tokens. Decide "signed in?" from GET /api/auth/me. Logout calls /api/auth/logout. Keep the demo sessionStorage + Bearer path.
6. API tests (supertest): login sets an httpOnly cookie; /me works with the cookie; a POST without X-Requested-With gets 403; a wrong Origin gets 403; logout clears the cookie; a real user's JWT as Bearer gets 401; a demo Bearer token still works. Run npm test, npm run test:api and npm run build, and fix things until all pass.
7. Check in the browser at 1280px and 375px: register, log in, refresh and stay signed in, log out, and from Admin open a demo in a new tab while the admin tab stays signed in. No console errors, and helmet's CSP still allows everything.
8. Update CLAUDE.md: replace the "Security note" line, remove "httpOnly-cookie auth" from "Not started" and add a Done line. Update the README Security section.
9. Commit as three commits:
   - "Auth: httpOnly cookie session with CSRF checks" (code + tests)
   - "Docs: cookie auth in CLAUDE.md and README"
   - "Add design system and UI restyle notes" (DESIGN_SYSTEM.md, docs/ui-restyle-prompts.md, docs/next-prompts.md)
   Then push to origin main (Render auto-deploys). Show me the test output and git log -5.
```

---

## Prompt 2: new UI (original design, "Shared Table")

```
Give FairSplit a new, original visual identity called "Shared Table": the warm, honest feel of friends settling up over chai in a hostel room. Do not imitate any existing app; design it from FairSplit's own ideas (fair shares, the split-circle logo, hostel life). Read CLAUDE.md and DESIGN_SYSTEM.md first.

Rules:
- Work on a new branch "ui-restyle". Do not push to main (Render auto-deploys main). Push the branch when done.
- Stack stays React 18 + TypeScript + Vite + plain CSS tokens (client/src/styles.css) + lucide-react + Recharts. No Tailwind, no component libraries.
- Only change client/ UI code. Do NOT change API calls, server, Prisma, client/src/split.ts or any money/settlement logic. Money stays in paise and is only formatted for display.
- Keep every feature and route: landing, sign-in/register, Overview, Groups, group page (balances, settle-up, UPI pay, recurring bills, manage group), Expenses (filters, paging), Add/Edit expense (4 split modes, live preview), Budgets, Notifications, Profile, Admin, demo banner, light/dark theme.

Identity:
- Palette (light): paper background #FAF7F2, cards #FFFFFF, ink text #1C1B19, secondary #5F5A52, lines #E7E1D6. Brand teal #0F766E (buttons, links, active nav). Owed to you = #15803D, you owe = clay #B4472E, pending = saffron #B7791F, settled = stone #78716C.
- Dark theme: warm charcoal #171513 background, #211E1B cards, same meanings with lighter tints. All text 4.5:1 contrast or better.
- Type: "Bricolage Grotesque" for headings and big numbers, "Inter" for body, tabular numbers for money. Self-host with @fontsource packages (no external font requests).
- Shape: 14px card radius, 1px warm borders, almost no shadow. Spacing on an 8px grid.

Signature elements (these make it ours):
1. Split ring: build on the split-circle logo. A donut showing each member's share of a group's spending (one color per member, member initials in the legend). Use it on the group header and the expense detail.
2. Receipt cards: each expense looks like a small receipt, with a dashed or perforated divider between the title row (category icon, description, payer avatar) and the split lines (who owes what). Amount right-aligned.
3. Handoff cards for settle-up: "Rahul → Priya" with two avatars joined by an arrow, ₹340 in large type, then Pay via UPI and Mark as paid. Status as a small stamp-style label: PENDING (saffron), CONFIRMED (green), REJECTED (clay).
4. Fairness meter: on the group page, a slim bar showing how evenly the group has paid over the last 3 months (computed in the client from data the page already has; no new API).
5. Friendly microcopy and empty states with simple line icons, e.g. "No expenses yet. Chai's on you?" Keep it short and kind.

Layout and screens:
- Phones: bottom tab bar (Home, Groups, a raised round "+" in the middle, Activity, Profile). Desktop: top nav with a centered ~1100px column.
- Overview: big net balance in Bricolage (short count-up that respects prefers-reduced-motion), "owed to you / you owe" underneath, quick actions (Add expense, Settle up), the forecast chart restyled, recent activity as receipt cards.
- Groups: cards with name, overlapping member avatars, small split ring and your balance pill.
- Group page: header with split ring and balance; tabs Expenses / Balances / Settle up / Recurring; month headings in the expense list.
- Add/Edit expense: bottom sheet on phones (reuse Modal). Large amount field, segmented control Equal / % / Shares / Exact, participant chips with avatars, live per-person preview styled as a receipt.
- Budgets: per-category bars (green, saffron near limit, clay over) and a category donut.
- Restyle toasts, skeleton loaders, modals and menus to match.

Quality:
- Keyboard access for tabs, sheets and menus; visible focus rings.
- Check every page at 375px and 1280px in light and dark: no console errors, no horizontal scroll. Use the Admin page to open a demo workspace and take screenshots of Overview, a group page, Add expense and Settle up.
- npm test, npm run test:api and npm run build must pass.

Finish:
- Rewrite DESIGN_SYSTEM.md for the new identity and update CLAUDE.md Status.
- Commit in small steps (tokens/fonts, nav, Overview, Groups, group page, Add expense, Settle up, Budgets, docs), push the ui-restyle branch and show me the screenshots. Do not merge until I say so.
```

When you like the result, say in the same chat: "Merge ui-restyle into main and push."
