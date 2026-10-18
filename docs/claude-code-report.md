# Group split editor: review report

Date: 2026-10-18
Scope: the new group split editor in FairSplit (`client/src/AddExpense.tsx`, `client/src/split.ts`, `client/src/App.tsx`, `client/src/styles.css`, `server/src/lib/money.ts`, `server/src/lib/money.test.ts`).

## Summary

- `npm test` and `npm run build` both passed before any changes, and both still pass (16 tests, up from 7).
- The client preview (`split.ts`) and the server (`money.ts`) give the same shares in all four modes, including how leftover paise are handed out. New tests check this.
- I fixed 4 bugs in the form and closed 1 gap in the server's money code. Nothing is known to be failing.
- `prisma/` was not touched.
- The seed has no group called "Hostel Room 214". It creates **CSE Project Team**, and the manual test steps below use that group.

## Plan

1. Run the tests and the build to get a baseline.
2. Add Vitest tests that compare `client/src/split.ts` with `server/src/lib/money.ts`, without adding new dependencies.
3. Move the code that builds each participant's `value` for `POST /expenses` into `split.ts`, so the tests cover the exact code that sends the request.
4. Review `AddExpense.tsx` for: stale state when the group changes, a payer who isn't a ticked participant, Exact mode sending rupees, and personal expenses still working.
5. Leave `prisma/` alone, then update the Status section of `CLAUDE.md`.

## Baseline (before changes)

```
> npm test
 ✓ src/lib/money.test.ts (7 tests)
 Test Files  1 passed (1)
      Tests  7 passed (7)

> npm run build
> tsc                              (server: OK)
> tsc -b && vite build             (client)
✓ 1580 modules transformed.
✓ built in 21.53s
```

## Findings and fixes

### 1. Members from the previous group could stay in the form (`AddExpense.tsx`)

**Problem:** When the group changed, the old member list stayed on screen and could be submitted until the new list arrived. If a fetch failed, the old list stayed for good. If you switched groups quickly, a slow response for an earlier group could arrive last and replace the right members with the wrong ones.

**Fix:** The member-loading effect now clears the list straight away, ignores any response that arrives after the group has changed again (it checks a flag that the effect's cleanup turns off), and clears old errors. While members load, Save is disabled and the form shows "Loading group members…".

### 2. Personal expenses could not be saved after trying a split mode (`AddExpense.tsx`)

**Problem:** `splitMethod` lived in the form state and wasn't reset. Steps to reproduce:

1. Pick a group.
2. Choose %.
3. Switch Group back to "Personal expense".

The split editor was now hidden, but the preview still ran in % mode with no values. Save stayed disabled, and the reason only showed as a tooltip.

**Fix:** The split method actually used is `isGroup ? f.splitMethod : "EQUAL"`. The preview and the request both use it, so personal expenses always save as Equal with you as the only participant.

### 3. Saving opened the wrong group, or a page that never loaded (`AddExpense.tsx`, `App.tsx`)

**Problem:** After saving a group expense, the form called `go("group")`. That page shows the group App last selected, which isn't necessarily the group chosen in the form. If you started from the Dashboard with no group selected, the page was stuck on "Loading group…".

**Fix:** `AddExpense` takes an optional `select` prop and calls it with the form's group before it navigates. `App.tsx` passes `select={setGroupId}`.

### 4. Payer not ticked: allowed, now explained (`AddExpense.tsx`)

This case is valid: someone pays for the others and owes nothing themselves. The server's settlement logic (`net[payer] += amount`, then `net[p] -= share` for each participant) still adds up to zero. The preview now says so, for example: "Charan gets back ₹300.00 from the others (Charan isn't ticked, so they're covering the others in full)."

### 5. Exact mode sending rupees: already correct, now tested (`split.ts`)

The form sends Exact values in rupees, and the server converts them with `toCents` (`Math.round(x * 100)`). The preview converts with `toPaise`, which does the same thing. Equal sends weight `1`, and %/Shares send the raw numbers. This mapping now lives in `participantValues()` in `split.ts`, and the tests run it.

### 6. Server accepted negative Exact shares (`money.ts`)

**Problem:** The parity tests found that `calculateSplit(1000, "EXACT", [-500, 1500])` was accepted because the values add up to the total. The live API was already safe, because zod's `nonnegative()` rejects negatives before this function runs. The money function itself should still never produce a negative share.

**Fix:** For EXACT and CUSTOM, `calculateSplit` now throws if any value is negative or not a whole number of paise. I added a test for this to `money.test.ts`.

### 7. Small change: Equal summary text (`split.ts`)

The summary said "₹X each (approx.)" even when the split was exact. It now shows the real amounts: "₹5.00 each", or "₹3.33–₹3.34 each" when some people pay 1 paisa more.

## Parity tests (`client/src/split.test.ts`)

Each case runs the form input through both paths and checks that both sides accept or reject it the same way. When it's accepted, it also checks that every share matches and that the shares add up to the total.

- **Client:** `previewSplit(toPaise(amount), method, raw)`
- **Server:** `participantValues`, then the route's conversion (`toCents` for EXACT), then `calculateSplit(toCents(amount), …)`

What it covers:

- **Equal:** remainders (₹10.01 over 3 people gives 334/334/333) and a 1-paisa total.
- **Exact:** valid splits, 1 paisa short, input prone to float errors (`0.1 + 0.2`), and blank fields.
- **%:** 33.33/33.33/33.34, under by 0.01%, over by 0.01%, and tiny totals.
- **Shares:** zero weights, fractional weights, and all zeros.
- **Negatives:** rejected by both sides.
- **"Split evenly":** its output for 1–7 people over several amounts is always accepted.
- **Random inputs:** 3,000 seeded random cases across all modes, about 20% of them deliberately off by one unit.

**How it runs, with no new dependencies:** the new `server/vitest.config.ts` adds `../client/src/**/*.test.ts` to the server's existing Vitest. `client/tsconfig.json` leaves `src/**/*.test.ts` out of the client build, so the client never needs `vitest`.

## Files changed

| File | Change |
|---|---|
| `client/src/AddExpense.tsx` | Fixes 1–4; builds the request with `participantValues` |
| `client/src/split.ts` | Added `participantValues()`; exact Equal summary |
| `client/src/App.tsx` | Passes `select={setGroupId}` to `AddExpense` |
| `client/src/split.test.ts` | New parity tests |
| `client/tsconfig.json` | Leaves test files out of the client build |
| `server/vitest.config.ts` | New; also runs the client test file |
| `server/src/lib/money.ts` | Rejects negative or fractional EXACT/CUSTOM values |
| `server/src/lib/money.test.ts` | Test for negative Exact values |
| `CLAUDE.md` | Status and Tests lines updated |

Not changed: `prisma/` (schema and seed) and `client/src/styles.css`.

## Final test and build output

```
> npm test
 ✓ src/lib/money.test.ts (8 tests)
 ✓ ../client/src/split.test.ts (8 tests)
 Test Files  2 passed (2)
      Tests  16 passed (16)

> npm run build
> tsc                              (server: OK)
> tsc -b && vite build             (client)
✓ 1580 modules transformed.
dist/assets/index-BKfQ-liu.js   168.83 kB │ gzip: 53.89 kB
✓ built in 4.43s
```

On the first run, the parity tests failed on finding 6 (negative Exact values). It passed after the fix.

## Still open

- **Nothing is known to be failing.** The fixes have not been clicked through in a browser yet; the steps below cover that.
- **Seed group name:** the seeded group is "CSE Project Team", not "Hostel Room 214". Renaming it is a one-line change in `prisma/seed.ts`, left until approved.
- **Fractional shares:** the Shares input uses `step="1"`, so the browser blocks values like 1.5 even though the server accepts them. This is left as is because the hint text asks for whole numbers.
- **No migrations:** there are still no committed Prisma migrations (as already noted in `CLAUDE.md`).

## Manual test steps

Setup: `docker compose up -d postgres`, `npm run db:seed`, `npm run dev`. Open http://localhost:5173 and log in as `galvin@example.com` / `password123`. On Windows PowerShell, use `npm.cmd`.

1. **Equal:** Groups → CSE Project Team → Add expense. Enter ₹10.01. The preview should show ₹3.34 / ₹3.34 / ₹3.33. Save, and you should land on CSE Project Team with the new expense listed.
2. **Percentage:** Choose %. Enter 33.33 / 33.33 / 33.34, and Save should enable. Change the last value to 33.33, and you should see "Assign the remaining 0.01%" with Save disabled.
3. **Exact:** Enter ₹100 and choose ₹ Exact. Enter 40 / 59.99, and you should see "₹0.01 still unassigned". Click "Split evenly"; the values should become 33.34 / 33.33 / 33.33 and Save should enable.
4. **Shares:** Enter ₹100 as 2 / 1 / 1, and the shares should be ₹50 / ₹25 / ₹25. Untick one person; their share should show "—" and the others should rescale.
5. **Payer not ticked:** Set Paid by to Charan and untick Charan. The note should say Charan gets back the full amount and isn't ticked. After saving, the group's Optimized settlement should show Galvin and Harish paying Charan.
6. **Personal expense:** Pick the group and choose %, then switch Group to "Personal expense". Save should work, and the expense should appear under Expenses with your share equal to the full amount.
7. **Switching groups:** Switch quickly between "Personal expense" and the group several times. The participant list should never show people from the wrong group.
8. **Starting from the Dashboard:** Reload the page, then go Dashboard → Add expense, choose the group, and save. You should land on CSE Project Team, not a page stuck on "Loading group…".
