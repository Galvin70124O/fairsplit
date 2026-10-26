# FairSplit Design System: "Shared Table"

The feel of friends settling up over chai in a hostel room: warm paper, honest ink, one teal. Everything is built from FairSplit's own ideas: fair shares, the split-circle logo and hostel life.

Source of truth: `client/src/styles.css` (tokens and all component CSS) and `client/src/ui.tsx` (shared components). Stack: React 18 + TypeScript + Vite, plain CSS tokens, lucide-react icons, Recharts. No Tailwind, no component libraries.

**Principles**
- Money is integer paise and is only formatted for display (`money()` in `ui.tsx`). The UI never computes balances; the server does.
- Colour carries meaning and is never the only signal: every amount has a word ("You get", "You owe", "Settled") or a stamp next to it.
- Cards, not tables. 14px radius, 1px warm borders, almost no shadow. Dashed rules mean "a receipt edge".
- Short, kind microcopy. Empty states have a line icon, one sentence and the action that fixes it.

---

## 1. Colour

All text tokens are at least 4.5:1 on both `--bg` and `--panel` (checked with a WCAG contrast script). Saffron and stone are too light for text on paper, so each has an `-ink` companion for text.

### Light (default)

| Role | Token | Hex | Notes |
|---|---|---|---|
| Paper (page) | `--bg` | `#FAF7F2` | |
| Card | `--panel` | `#FFFFFF` | |
| Well / hover | `--panel-2` | `#F6F2EB` | hovered rows, segmented track, inner boxes |
| Fill | `--fill` | `#F0EBE2` | bar tracks, skeletons, neutral chips |
| Line | `--border` | `#E7E1D6` | card borders, dividers |
| Line strong | `--border-strong` | `#D6CDBF` | inputs, buttons, dashed receipt rules |
| Ink | `--text` | `#1C1B19` | 16.1:1 on paper |
| Secondary | `--text-2` | `#5F5A52` | 6.4:1 |
| Muted | `--text-3` | `#6B645C` | 5.4:1 |
| Brand teal | `--brand` | `#0F766E` | primary buttons, links, active nav, focus ring (5.1:1) |
| Brand hover | `--brand-hover` | `#0B5F58` | |
| On brand | `--brand-ink` | `#FFFFFF` | 5.5:1 on teal |
| Owed to you | `--pos` | `#15803D` | 4.7:1 |
| You owe (clay) | `--neg` | `#B4472E` | 5.1:1 |
| Pending (saffron) | `--warn` | `#B7791F` | fills and bars only (3.4:1) |
| Saffron text | `--warn-ink` | `#8F5E14` | 5.2:1 |
| Settled (stone) | `--settled` | `#78716C` | fills only |
| Stone text | `--settled-ink` | `#6B645C` | 5.4:1 |
| Tints | `--pos-bg` `--neg-bg` `--warn-bg` `--settled-bg` | `#EDF6EF` `#FBEFEB` `#FBF3E4` `#F1EEEA` | pills, banners |
| Overlay | `--overlay` | `rgba(28,27,25,.42)` | modal backdrop |

### Dark (`[data-theme="dark"]`, warm charcoal)

| Token | Hex | Token | Hex |
|---|---|---|---|
| `--bg` | `#171513` | `--brand` | `#4FB8AC` (ink `#10201E`) |
| `--panel` | `#211E1B` | `--pos` | `#5CC48C` |
| `--panel-2` | `#2A2622` | `--neg` | `#EB8A70` |
| `--fill` | `#322D28` | `--warn` / `--warn-ink` | `#E3A74F` |
| `--border` | `#36312C` | `--settled` / `--settled-ink` | `#ADA69F` |
| `--border-strong` | `#4A433C` | tints | the matching colour at 12-13% alpha |
| `--text` | `#F3EEE6` (14.4:1 on cards) | `--text-2` | `#C9C1B5` (9.3:1) |
| `--text-3` | `#A39B8F` (6.0:1) | `--overlay` | `rgba(0,0,0,.58)` |

### Member colours (split ring)

Eight hues in a fixed order, `--m1` … `--m8`, validated with the dataviz palette checker on the card surface of each theme (lightness band, chroma floor, CVD separation of adjacent slices, normal-vision separation all pass). Light: `#2A78D6 #EB6834 #1BAF7A #EDA100 #E87BA4 #008300 #6250D6 #E34948`. Dark: `#3987E5 #D95926 #199E70 #C98500 #D55181 #008300 #9085E9 #E66767`.

- A member's colour comes from their position in the group (`memberColors()` / `orderMembers()` in `ui.tsx`: owner first, then join order), so a person has the same colour on every page.
- Never cycled: a 9th slice folds into a stone "Others" slice.
- Some light hues are below 3:1 on white, so a ring always has a legend with initials, name, amount and percent, plus an `aria-label`/sr-only label.
- Budgets reuse the same slots for categories (by position in `/categories`).

---

## 2. Type

Self-hosted with `@fontsource-variable/bricolage-grotesque` and `@fontsource-variable/inter` (imported in `main.tsx`; no external font requests, so the server's CSP stays `font-src 'self'`).

- `--font-display`: Bricolage Grotesque, for h1-h3, the logo, big numbers (hero balance, handoff amounts, receipt totals).
- `--font`: Inter, for everything else.
- Money: `font-variant-numeric: tabular-nums` (`.num`, and built into the figure styles).

| Style | Size / line | Weight |
|---|---|---|
| Hero balance | 56/60 (44/48 on phones) | 700, −0.035em |
| Handoff amount | 34/40 (30 on phones) | 700 |
| h1 | 30/36 (24/30 on phones) | 650 |
| h2 | 18/24 | 650 |
| h3 / month label | 15/20 | 650 |
| Body | 14/20 | 400 |
| Labels, buttons | 13-14 | 550 |
| Small | 12/16 | 400 |
| Stamp | 10.5, uppercase, +0.12em | 750 |

---

## 3. Shape, space, motion

- Spacing on an 8px grid (4px allowed inside controls). Page column `--page-max: 1100px`, 24px side padding (16px on phones).
- Radius: cards `--radius-card: 14px`, inputs `--radius: 10px`, small inner pieces `6px`, buttons/pills/chips fully round.
- Borders: 1px `--border` on cards. Dashed `--border-strong` for receipt tear lines, receipt totals and section dividers inside cards.
- Shadow: none on cards. `--float-shadow` only on menus, modals, toasts and chart tooltips.
- Motion: `pop` (menus, modals), `sheet` (bottom sheets, toasts), `pulse` (skeletons), the count-up. `prefers-reduced-motion` disables all of it, and `useCountUp` jumps straight to the value.
- Focus: `:focus-visible` gets a 2px teal outline with 2px offset; inputs get a teal border plus a 3px teal halo.

---

## 4. Signature components

### Split ring (`SplitRing`, `RingWithLegend` in `ui.tsx`)
The logo's split circle grown into a donut: one segment per member, 2-3px surface gaps between segments, track in `--fill`. Used on:
- the group header: each member's share of the group's spending over the last 3 UTC months (current month plus the two before), from every expense via `GET /api/groups/:id/shares?months=3`. People who have left appear as one grey (`--settled`) "Former members" slice;
- receipt cards ("View split"): how that expense was split;
- group cards: a small membership ring (equal segments in member colours);
- Budgets: spending by category.

### Receipt card (`Receipt.tsx`)
Title row: category icon tile, description, payer avatar + "Rahul paid · 17 Oct", amount right-aligned in Bricolage, ⋯ menu. Then a dashed tear line with half-circle bites cut into both card edges (`.perf`), then the split lines: avatar, name ("You" first and bold, "· paid" for the payer), amount. More than 4 people collapse behind "+N more". The footer names the split method and toggles the ring view. On Overview, where the API only returns your own share, the lines show "Your share".

### Handoff card (`Handoff.tsx`)
"Rahul → Priya": two 40px avatars joined by a dashed arrow, names underneath, the amount large (clay when you pay, green when you receive), an optional stamp, a meta line, then actions (Pay via UPI, Mark as paid, Confirm/Reject, Cancel payment).

### Stamp (`Stamp`)
Rubber-stamp status: uppercase, letter-spaced, double-ruled border, tilted −3°. PENDING saffron ink, CONFIRMED green, REJECTED clay.

### Fairness meter (`Fairness.tsx`)
A slim gradient track (clay tint → saffron tint → green tint) with a teal knob, on the group header. Evenness = 1 − (money fronted beyond people's own shares ÷ total spent) over the same window (from `/shares`). A verdict ("Very even", "Fairly even", "A bit lopsided", "Lopsided"), who has fronted the most, and a caption with the expense count and start date. Display only; it never feeds balances.

---

## 5. Other components

- **Buttons** (`.btn`): 40px (32px `.sm`), fully round, 550 weight. `primary` teal, default white with strong border, `ghost` borderless, `danger` clay.
- **Segmented control** (`Segmented`): pill track in `--panel-2`; the selected pill is white with a 1px ring. `role="radiogroup"`, arrow keys/Home/End move and select. Used for Equal / % / Shares / Exact and UPI / Cash.
- **Tabs** (`Tabs`, `TabPanel`): text tabs with a 3px teal underline and optional count bubble (saffron when you have something to do). WAI-ARIA tabs with roving tabindex and arrow keys.
- **Pills** (`BalancePill`): "You get ₹x" green, "You owe ₹x" clay, "Settled" stone; `them` variant says "Gets back / Owes".
- **Avatars**: initials on a 20% tint of the member colour with a 1.5px ring of the same colour; overlapping rows get a 2px card-coloured outline.
- **Participant chips** (Add expense): avatar + first name + tick, `aria-pressed`. Excluded people go grey.
- **Menus**: 12px radius, float shadow, 36px items. Focus moves to the first item on open, arrows/Home/End move, Esc closes and returns focus, Tab closes.
- **Modal / bottom sheet** (`Modal`): 18px radius dialog on desktop; on phones a full-width sheet with 22px top corners, a grabber, slide-up, sticky footer. Esc, backdrop click, focus trap and focus return as before. Add/Edit expense uses it on phones (`sheet` prop), over the page you were on.
- **Toasts**: ink pill (`--inverse-bg`) with a check or alert icon, bottom centre, above the tab bar on phones. Errors are clay.
- **Skeletons**: `SkeletonCards` (receipt-shaped), `SkeletonRows` (tables), pulsing `--fill`.
- **Empty states** (`Empty`): dashed-circle line icon, optional bold title, one kind sentence, an action. Examples: "No expenses yet. Chai's on you?", "All square. Nobody owes anybody in Room 214.", "All quiet."
- **Bars**: 8px round; green, saffron from 80% (server status WARNING), clay when over (CRITICAL).
- **Charts** (Recharts, `TrendChart.tsx`): one teal series, 4px rounded bar tops, dashed outline for the projected rest, dotted horizontal grid, no axis lines, sr-only data table. Colours come from CSS, so they follow the theme.
- **Tables**: only Admin uses them now: 40px header in `--panel-2`, 52px rows.

---

## 6. Layout

- **Desktop**: sticky 64px header (translucent paper, blur) with the logo, pill-shaped nav (Overview, Groups, Expenses, Budgets), Add expense, the bell and the account menu. Content in a centred 1100px column.
- **Phones (≤760px)**: compact header (logo, bell, account menu) and a fixed bottom tab bar: Home, Groups, a raised 56px round teal "+", Activity (Expenses), Profile. Profile lists Budgets, Notifications, Admin, theme and sign out on phones.
- **Tablet (≤1000px)**: two-column layouts stack.
- All grid tracks use `minmax(0, …)`. Every page was checked at 375px and 1280px in both themes with no horizontal scroll.

**Screens**
- Overview: greeting, hero card with the count-up net balance, "Owed to you / You owe", Add expense + Settle up, three stat cards, the forecast chart, recent activity as receipts, groups with balance pills, spending by category.
- Groups: grid of cards (name, counts, small ring, overlapping avatars, balance pill).
- Group page: header card (ring + legend, your balance pill, Add expense, Settle up, settings, fairness meter), then tabs: Expenses (receipts under month headings, Show older), Balances, Settle up (suggested handoffs, pending handoffs, stamped payment history), Recurring.
- Add/Edit expense: big ₹ amount field, description, date, category, group, payer, the segmented split control, chips, per-person inputs for non-equal modes, Repeats monthly, notes, and a live receipt preview (sticky on desktop).
- Budgets: category rows with icon, "₹x of ₹y · n%", left/over and a status word, a bar each, a total line, and a "Where it went" donut.

---

## 7. Dark mode

`data-theme="dark"` on `<html>`, stored in `localStorage` as `fairsplit_theme_v3` and toggled from the account menu (or Profile on phones). Light is the default. `client/public/theme-init.js` applies the saved theme before first paint; it is a same-origin file, not inline, because the server's CSP only allows `script-src 'self'`.
