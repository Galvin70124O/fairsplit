/**
 * Demo workspaces: one realistic, self-contained dataset per demo session (Room 214 with six months of history
 * and recurring bills, a settled Goa trip, a CSE project group, budgets and notifications), dated relative to `now`.
 *
 * Everything is computed in memory with pre-generated ids, checked (every split adds up, every group's balances
 * sum to zero), then written in ONE transaction of createMany calls. Used by POST /api/admin/demo,
 * POST /api/demo/reset and `npm run db:demo`.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { PrismaClient, SplitMethod } from "@prisma/client";
import { calculateSplit, formatRupees, groupBalances, optimizeSettlements } from "./money.js";
import { newInviteCode } from "./inviteCode.js";
import { periodOf } from "./recurring.js";
import { HttpError } from "../middleware/errors.js";

export const DEMO_DOMAIN = "demo.fairsplit";
export const DEMO_TTL_MS = 24 * 3600 * 1000;
const NAMES = ["Galvin", "Charan", "Harish", "Arjun", "Priya", "Rahul", "Sneha"] as const;
type Name = (typeof NAMES)[number];
const CATEGORIES = ["Food", "Transport", "Entertainment", "Rent", "Projects", "Utilities"];

/** Session workspaces use demo-<key>@demo.fairsplit (+ arjun-<key>@…); the key ties a workspace together. */
export function workspaceKeyOf(email: string) {
  return email.toLowerCase().match(new RegExp(`-([a-z0-9]+)@${DEMO_DOMAIN.replace(".", "\\.")}$`))?.[1] ?? null;
}
const emailFor = (name: Name, key: string) => `${name === "Galvin" ? "demo" : name.toLowerCase()}-${key}@${DEMO_DOMAIN}`;

const DEMO_FULL = "The demo is full right now. Try again in a little while, or create a free account.";
/** Every unexpired session workspace, counted by its main user. */
export const activeDemoMains = (now = new Date()) => ({ isDemo: true, email: { startsWith: "demo-", endsWith: `@${DEMO_DOMAIN}` }, demoExpiresAt: { gt: now } });

const r = (rupees: number) => Math.round(rupees * 100); // rupees -> paise
/** Deterministic PRNG (mulberry32): every workspace gets the same believable history. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Who = string;
type Draft = { key: string; description: string; amountCents: number; category: string; payer: Who; date: Date; method: SplitMethod; people: Who[]; values?: number[] };
type Pay = { payerId: Who; receiverId: Who; amountCents: number; status: "CONFIRMED" | "PENDING"; date: Date; reference: string };
type Ledger = { payerId: Who; amountCents: number; date: Date; participants: { userId: Who; shareCents: number }[] };

export type DemoOptions =
  /**
   * A per-session workspace: random key, isDemo users that expire after 24 hours, unusable passwords.
   * `cap`: refuse (503) once that many are active. `replaces`: the old workspace's main user, claimed so that
   * several resets at once can only build one new workspace (409 for the rest).
   */
  | { mode: "session"; cap?: number; replaces?: string }
  /** `npm run db:demo`: the fixed @example.com logins (password123) as a persistent local workspace. */
  | { mode: "seed"; passwordHash: string };

export type DemoWorkspace = { key: string; galvinId: string; groupId: string; userIds: string[]; expiresAt: Date | null; counts: Record<string, number>; ms: number };

export async function buildDemoWorkspace(prisma: PrismaClient, now: Date, opts: DemoOptions = { mode: "session" }): Promise<DemoWorkspace> {
  const started = Date.now();
  const Y = now.getUTCFullYear(), M = now.getUTCMonth(), D = now.getUTCDate();
  /** Date in the month `offset` months back (0 = this month), clamped so nothing lands in the future. */
  const day = (offset: number, d: number) => (offset === 0 && d > D ? new Date(Date.UTC(Y, M, D)) : new Date(Date.UTC(Y, M - offset, d)));
  const monthName = (offset: number) => new Date(Date.UTC(Y, M - offset, 1)).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });

  const key = opts.mode === "seed" ? "seed" : randomBytes(6).toString("hex");
  const id = (k: string) => `dw-${key}-${k}`;
  const expiresAt = opts.mode === "session" ? new Date(now.getTime() + DEMO_TTL_MS) : null;

  const { cap, replaces } = opts.mode === "session" ? opts : {};
  // Cheap early answer; the check that counts is inside the transaction below.
  if (cap !== undefined && (await prisma.user.count({ where: activeDemoMains(now) })) >= cap) throw new HttpError(503, DEMO_FULL);

  // Categories are reference data: make sure they exist (a fresh database may only have run migrations).
  const cat: Record<string, string> = {};
  await prisma.category.createMany({ data: CATEGORIES.map(name => ({ name })), skipDuplicates: true });
  for (const c of await prisma.category.findMany({ where: { name: { in: CATEGORIES } } })) cat[c.name] = c.id;

  // ---- Users -----------------------------------------------------------------------------------
  const unusable = `!demo:${randomBytes(16).toString("hex")}`; // not a bcrypt hash: no password can ever match
  const u = Object.fromEntries(NAMES.map(n => [n, randomUUID()])) as Record<Name, Who>;
  const users = NAMES.map(n => ({
    id: u[n],
    name: opts.mode === "session" && n === "Galvin" ? "Galvin (Demo)" : n,
    email: opts.mode === "seed" ? `${n.toLowerCase()}@example.com` : emailFor(n, key),
    passwordHash: opts.mode === "seed" ? opts.passwordHash : unusable,
    // Clearly fake UPI IDs: "@fairsplit" is not a bank handle, so a real payment can't reach anyone.
    upiId: `${n.toLowerCase()}.demo@fairsplit`,
    isDemo: true, demoExpiresAt: expiresAt, createdAt: now,
  }));
  const { Galvin: G, Arjun: A, Priya: P, Rahul: R, Sneha: S, Charan: C, Harish: H } = u;

  // ---- Groups ----------------------------------------------------------------------------------
  const room = [G, A, P, R, S], goa = [G, A, R, C], cse = [G, C, H];
  const groups = [
    { id: id("g-room"), name: "Room 214", members: room },
    { id: id("g-goa"), name: "Goa Trip – Sept", members: goa },
    { id: id("g-cse"), name: "CSE Project Team", members: cse },
  ];

  // ---- Room 214: five months of history plus the current month --------------------------------
  const roomDrafts: Draft[] = [];
  const all = room;
  const without = (who: Who) => all.filter(x => x !== who);
  const electricity = [1840, 2120, 2580, 2460, 2210];
  const casualCount = [7, 8, 10, 8, 6];
  for (let offset = 5; offset >= 1; offset--) {
    const i = 5 - offset;
    const rand = rng(214 + offset);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    const between = (lo: number, hi: number, step = 1) => Math.round((lo + rand() * (hi - lo)) / step) * step;
    const p = (k: number) => all[(i + k) % all.length];
    const tag = `m${offset}`;
    roomDrafts.push(
      { key: `${tag}-rent`, description: `Room rent, ${monthName(offset)}`, amountCents: r(24000), category: "Rent", payer: p(2), date: day(offset, 2), method: "EQUAL", people: all },
      { key: `${tag}-wifi`, description: "ACT Fibernet, monthly plan", amountCents: r(1199), category: "Utilities", payer: A, date: day(offset, 5), method: "EQUAL", people: all },
      { key: `${tag}-mess`, description: `Mess fee, ${monthName(offset)}`, amountCents: r(14000), category: "Food", payer: p(0), date: day(offset, 10), method: "EQUAL", people: all },
      { key: `${tag}-power`, description: "Electricity bill (BESCOM)", amountCents: r(electricity[i]), category: "Utilities", payer: p(3), date: day(offset, 22), method: "EQUAL", people: all },
    );
    const templates: (() => Omit<Draft, "key" | "date">)[] = [
      () => ({ description: "DMart groceries", amountCents: r(between(1000, 2500, 0.5)), category: "Food", payer: pick(all), method: "EQUAL", people: all }),
      () => {
        const people = all.filter(() => rand() > 0.25).slice(0, 4);
        const ppl = people.length >= 2 ? people : all.slice(0, 3);
        const parts = ppl.map(() => between(140, 380, 10) * 100);
        return { description: pick(["Swiggy order, biryani", "Zomato order, North Indian", "Swiggy order, momos", "Zomato order, pizza"]), amountCents: parts.reduce((a, b) => a + b, 0), category: "Food", payer: pick(ppl), method: "EXACT", people: ppl, values: parts };
      },
      () => { const two = [pick(all), pick(all)]; const ppl = two[0] === two[1] ? all.slice(0, 2) : two;
        return { description: pick(["Uber to Majestic", "Auto to campus", "Ola to Koramangala", "Rapido to the station"]), amountCents: r(between(90, 480, 1)), category: "Transport", payer: ppl[0], method: "EQUAL", people: ppl }; },
      () => { const out = pick(all); return { description: pick(["Movie night, PVR", "Movie night, INOX"]), amountCents: r(between(1400, 2200, 10)), category: "Entertainment", payer: pick(without(out)), method: "EQUAL", people: without(out) }; },
      () => ({ description: "Cleaning supplies", amountCents: r(between(300, 650, 1)), category: "Utilities", payer: pick(all), method: "EQUAL", people: all }),
      () => ({ description: "Bisleri water cans", amountCents: r(between(240, 360, 20)), category: "Utilities", payer: pick(all), method: "EQUAL", people: all }),
      () => { const big = pick(all); return { description: "Pizza night, Domino's", amountCents: r(between(1100, 1700, 10)), category: "Food", payer: pick(all), method: "SHARES", people: all, values: all.map(x => (x === big ? 2 : 1)) }; },
    ];
    for (let k = 0; k < casualCount[i]; k++) {
      const e = (k < templates.length ? templates[k] : pick(templates))();
      roomDrafts.push({ ...e, key: `${tag}-c${k}`, date: day(offset, 3 + Math.floor((k * 25) / casualCount[i]) + Math.floor(rand() * 2)) });
    }
    if (offset === 3) {
      roomDrafts.push(
        { key: `${tag}-cake`, description: "Birthday cake for Priya", amountCents: r(840), category: "Food", payer: R, date: day(offset, 18), method: "EQUAL", people: without(P) },
        { key: `${tag}-clean`, description: "Room deep-cleaning service", amountCents: r(1500), category: "Utilities", payer: G, date: day(offset, 25), method: "PERCENTAGE", people: all, values: [30, 20, 20, 15, 15] },
      );
    }
  }
  // Current month, explicit so the budget states are predictable (Food near its limit, Entertainment over).
  roomDrafts.push(
    { key: "m0-rent", description: `Room rent, ${monthName(0)}`, amountCents: r(24000), category: "Rent", payer: P, date: day(0, 1), method: "EQUAL", people: all },
    { key: "m0-c0", description: "DMart groceries", amountCents: r(1846.5), category: "Food", payer: S, date: day(0, 3), method: "EQUAL", people: all },
    { key: "m0-wifi", description: "ACT Fibernet, monthly plan", amountCents: r(1199), category: "Utilities", payer: A, date: day(0, 5), method: "EQUAL", people: all },
    { key: "m0-c1", description: "Swiggy order, biryani", amountCents: r(1120), category: "Food", payer: G, date: day(0, 6), method: "EXACT", people: [G, A, R, S], values: [r(320), r(280), r(260), r(260)] },
    { key: "m0-c2", description: "Uber to Majestic", amountCents: r(386), category: "Transport", payer: A, date: day(0, 8), method: "EQUAL", people: [A, G] },
    { key: "m0-mess", description: `Mess fee, ${monthName(0)}`, amountCents: r(14000), category: "Food", payer: R, date: day(0, 10), method: "EQUAL", people: all },
    { key: "m0-c3", description: "Movie night, PVR", amountCents: r(2040), category: "Entertainment", payer: G, date: day(0, 12), method: "EQUAL", people: without(P) },
    { key: "m0-c4", description: "Pizza night, Domino's", amountCents: r(1560), category: "Food", payer: S, date: day(0, 13), method: "SHARES", people: all, values: [2, 1, 1, 1, 1] },
    { key: "m0-c5", description: "DMart groceries", amountCents: r(2480), category: "Food", payer: G, date: day(0, 14), method: "EQUAL", people: all },
    { key: "m0-c6", description: "Bowling at Smaaash", amountCents: r(3360), category: "Entertainment", payer: R, date: day(0, 15), method: "EQUAL", people: without(S) },
    { key: "m0-c7", description: "Birthday cake for Sneha", amountCents: r(780), category: "Food", payer: A, date: day(0, 16), method: "EQUAL", people: without(S) },
    { key: "m0-c8", description: "Zomato order, North Indian", amountCents: r(1084), category: "Food", payer: P, date: day(0, 17), method: "EXACT", people: [P, G, R], values: [r(384), r(420), r(280)] },
    { key: "m0-c9", description: "Auto to campus", amountCents: r(140), category: "Transport", payer: G, date: day(0, 18), method: "EQUAL", people: [G, R] },
  );

  const cseDrafts: Draft[] = [
    { key: "cse-arduino", description: "Arduino Uno and sensor kit, Robu.in", amountCents: r(2349), category: "Projects", payer: C, date: day(1, 24), method: "EQUAL", people: cse },
    { key: "cse-synopsis", description: "Printing, synopsis (3 copies)", amountCents: r(186), category: "Projects", payer: H, date: day(1, 29), method: "EQUAL", people: cse },
    // Charan bought the supplies, so the demo user owes in this group and "Pay via UPI" has something to show.
    { key: "cse-supplies", description: "Project supplies", amountCents: r(1200), category: "Projects", payer: C, date: day(0, 2), method: "PERCENTAGE", people: cse, values: [40, 30, 30] },
    { key: "cse-chart", description: "Chart paper and markers", amountCents: r(240), category: "Projects", payer: G, date: day(0, 7), method: "EQUAL", people: cse },
    { key: "cse-wires", description: "Jumper wires and breadboard", amountCents: r(415), category: "Projects", payer: H, date: day(0, 13), method: "EQUAL", people: cse },
    { key: "cse-cab", description: "Ola to the project expo", amountCents: r(612), category: "Transport", payer: G, date: day(0, 16), method: "EQUAL", people: cse },
    { key: "cse-binding", description: "Spiral binding, final report", amountCents: r(150), category: "Projects", payer: C, date: day(0, 17), method: "EQUAL", people: cse },
  ];

  const goaDrafts: Draft[] = [
    { key: "goa-train-out", description: "Train to Madgaon, sleeper", amountCents: r(3180), category: "Transport", payer: R, date: day(1, 5), method: "EQUAL", people: goa },
    { key: "goa-hostel", description: "Zostel Anjuna, 2 nights", amountCents: r(5600), category: "Entertainment", payer: G, date: day(1, 6), method: "EQUAL", people: goa },
    { key: "goa-scooter", description: "Scooter rental, 2 Activas for 3 days", amountCents: r(2400), category: "Transport", payer: A, date: day(1, 6), method: "EQUAL", people: goa },
    { key: "goa-dinner1", description: "Dinner at Britto's, Baga", amountCents: r(2860), category: "Food", payer: C, date: day(1, 6), method: "EXACT", people: goa, values: [r(680), r(860), r(640), r(680)] },
    { key: "goa-fuel", description: "Petrol for the scooters", amountCents: r(600), category: "Transport", payer: R, date: day(1, 7), method: "EQUAL", people: goa },
    { key: "goa-fort", description: "Fort Aguada entry and parking", amountCents: r(240), category: "Entertainment", payer: G, date: day(1, 7), method: "EQUAL", people: goa },
    { key: "goa-thali", description: "Seafood thali, Calangute", amountCents: r(1940), category: "Food", payer: A, date: day(1, 7), method: "EQUAL", people: goa },
    { key: "goa-parasail", description: "Parasailing at Baga", amountCents: r(3600), category: "Entertainment", payer: A, date: day(1, 8), method: "EXACT", people: goa, values: [r(1500), r(1500), r(300), r(300)] },
    { key: "goa-breakfast", description: "Breakfast at Artjuna Cafe", amountCents: r(1180), category: "Food", payer: C, date: day(1, 8), method: "EQUAL", people: goa },
    { key: "goa-train-back", description: "Train back to Bengaluru, sleeper", amountCents: r(3180), category: "Transport", payer: R, date: day(1, 8), method: "EQUAL", people: goa },
  ];

  // ---- Shares (calculateSplit, like the API) ---------------------------------------------------
  const split = (d: Draft) => {
    const raw = d.method === "EQUAL" ? d.people.map(() => 1) : d.values!;
    const shares = calculateSplit(d.amountCents, d.method, raw);
    if (shares.reduce((a, b) => a + b, 0) !== d.amountCents) throw new Error(`Demo data: shares don't add up for ${d.key}`);
    return { shares, stored: raw.map(v => (d.method === "PERCENTAGE" || d.method === "SHARES" ? Math.round(v * 100) : v)) };
  };
  const ledgerOf = (d: Draft): Ledger => {
    const { shares } = split(d);
    return { payerId: d.payer, amountCents: d.amountCents, date: d.date, participants: d.people.map((userId, i) => ({ userId, shareCents: shares[i] })) };
  };

  // ---- Settlements -----------------------------------------------------------------------------
  const refRand = rng(4242);
  const upiRef = () => "4" + Array.from({ length: 11 }, () => Math.floor(refRand() * 10)).join("");
  const confirmed = (ps: Pay[]) => ps.map(s => ({ ...s, status: "CONFIRMED" }));
  /** Settle balances as of `cutoff`, rounded down to `roundTo` paise per payment, dated `on`. */
  const settleUpTo = (ledgers: Ledger[], prior: Pay[], cutoff: Date, on: Date, roundTo = 10000): Pay[] =>
    optimizeSettlements(groupBalances(ledgers.filter(l => l.date <= cutoff), confirmed(prior)))
      .map(t => ({ payerId: t.from, receiverId: t.to, amountCents: Math.floor(t.amountCents / roundTo) * roundTo, status: "CONFIRMED" as const, date: on, reference: upiRef() }))
      .filter(s => s.amountCents >= Math.min(roundTo, 10000));

  const roomLedgers = roomDrafts.map(ledgerOf);
  const roomPays: Pay[] = [];
  for (const offset of [4, 2]) roomPays.push(...settleUpTo(roomLedgers, roomPays, new Date(Date.UTC(Y, M - offset + 1, 0)), day(offset - 1, 3 + (offset % 3))));
  if (D >= 11) roomPays.push(...settleUpTo(roomLedgers, roomPays, day(0, 10), day(0, 11)));
  // One payment to Galvin still waiting for him to confirm (when anyone owes him; early in a month nobody may).
  const toGalvin = optimizeSettlements(groupBalances(roomLedgers, confirmed(roomPays))).filter(t => t.to === G).sort((a, b) => b.amountCents - a.amountCents)[0];
  const pending: Pay | null = toGalvin && toGalvin.amountCents >= 1000
    ? { payerId: toGalvin.from, receiverId: G, amountCents: Math.floor(toGalvin.amountCents / 1000) * 1000, status: "PENDING", date: day(0, 18), reference: upiRef() }
    : null;
  if (pending) roomPays.push(pending);
  const goaPays = settleUpTo(goaDrafts.map(ledgerOf), [], day(1, 30), day(1, 10), 1); // exact: Goa is fully settled

  // ---- Zero-sum check before anything is written ------------------------------------------------
  for (const [g, drafts, pays] of [[groups[0], roomDrafts, roomPays], [groups[1], goaDrafts, goaPays], [groups[2], cseDrafts, []]] as const) {
    const net = groupBalances(drafts.map(ledgerOf), confirmed([...pays]));
    const sum = Object.values(net).reduce((a, b) => a + b, 0);
    if (sum !== 0) throw new Error(`Demo data: ${g.name} balances sum to ${sum} paise, not 0`);
  }

  // ---- Recurring templates (Room 214 rent, Wi-Fi, mess), linked to the bills above by period ---
  const templates = [
    { key: "rent", tid: id("rec-rent"), description: "Room rent", amountCents: r(24000), category: "Rent", payer: P, day: 1 },
    { key: "wifi", tid: id("rec-wifi"), description: "ACT Fibernet, monthly plan", amountCents: r(1199), category: "Utilities", payer: A, day: 5 },
    { key: "mess", tid: id("rec-mess"), description: "Mess fee", amountCents: r(14000), category: "Food", payer: R, day: 10 },
  ];
  const templateFor = (draftKey: string) => templates.find(t => draftKey.endsWith(`-${t.key}`));

  // ---- Rows ------------------------------------------------------------------------------------
  const expenseRows: any[] = [], participantRows: any[] = [];
  for (const [g, drafts] of [[groups[0], roomDrafts], [groups[1], goaDrafts], [groups[2], cseDrafts]] as const) {
    for (const d of drafts) {
      const eid = id(`e-${d.key}`), t = g === groups[0] ? templateFor(d.key) : undefined;
      const { shares, stored } = split(d);
      expenseRows.push({ id: eid, description: d.description, amountCents: d.amountCents, date: d.date, categoryId: cat[d.category], groupId: g.id, payerId: d.payer,
        splitMethod: d.method, recurringExpenseId: t?.tid ?? null, recurringPeriod: t ? periodOf(d.date) : null, createdAt: d.date });
      d.people.forEach((userId, i) => participantRows.push({ id: randomUUID(), expenseId: eid, userId, shareCents: shares[i], value: stored[i] }));
    }
  }
  const settlementRows = [...roomPays.map(p => [groups[0].id, p] as const), ...goaPays.map(p => [groups[1].id, p] as const)].map(([groupId, s]) => {
    const confirmedAt = s.status === "CONFIRMED" ? new Date(s.date.getTime() + 6 * 3600e3) : null;
    return { id: randomUUID(), groupId, payerId: s.payerId, receiverId: s.receiverId, amountCents: s.amountCents, status: s.status, method: "UPI", reference: s.reference, createdAt: s.date, confirmedAt, settledAt: confirmedAt };
  });
  const templateRows = templates.map(t => ({ id: t.tid, description: t.description, amountCents: t.amountCents, frequency: "MONTHLY" as const, startDate: day(5, t.day), dayOfMonth: t.day,
    nextRunAt: new Date(Date.UTC(Y, M + 1, t.day)), splitMethod: "EQUAL" as const, groupId: groups[0].id, categoryId: cat[t.category], payerId: t.payer,
    participantIds: room, participantValues: room.map(() => 1), active: true }));

  const month = new Date(Date.UTC(Y, M, 1));
  const budgets: [string, number][] = [["Food", 6000], ["Transport", 1500], ["Entertainment", 1000], ["Utilities", 1200]];
  const budgetRows = budgets.map(([name, rupees]) => ({ id: randomUUID(), userId: G, categoryId: cat[name], month, limitCents: r(rupees) }));

  // Notifications that match the data: budget warnings, the pending payment, Galvin's confirmed payments this month.
  const mine = participantRows.filter(p => p.userId === G).map(p => ({ ...p, e: expenseRows.find(e => e.id === p.expenseId) })).filter(p => p.e.date >= month);
  const spent = (name: string) => mine.filter(p => p.e.categoryId === cat[name]).reduce((a, p) => a + p.shareCents, 0);
  const nameOf = (uid: Who) => NAMES.find(n => u[n] === uid)!;
  const notificationRows: any[] = [];
  for (const [name, rupees] of budgets) {
    const pct = Math.round((spent(name) / r(rupees)) * 100);
    if (pct >= 80) notificationRows.push({ id: randomUUID(), userId: G, type: "BUDGET_WARNING", message: `You've reached ${pct}% of your ${name} budget.`, createdAt: day(0, 15) });
  }
  if (pending) notificationRows.push({ id: randomUUID(), userId: G, type: "SETTLEMENT_REMINDER", createdAt: pending.date,
    message: `${nameOf(pending.payerId)} marked ${formatRupees(pending.amountCents)} as paid to you in Room 214 (UPI, ref ${pending.reference}). Confirm it on the group page.` });
  for (const s of roomPays.filter(s => s.status === "CONFIRMED" && s.payerId === G && s.date >= month))
    notificationRows.push({ id: randomUUID(), userId: G, type: "SETTLEMENT_REMINDER", createdAt: s.date, message: `${nameOf(s.receiverId)} confirmed your ${formatRupees(s.amountCents)} payment in Room 214.` });

  // ---- One transaction ---------------------------------------------------------------------------
  await prisma.$transaction(async tx => {
    if (cap !== undefined) {
      // The lock is held until this commits, so two requests can't both take the last slot.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('demo-cap'))`;
      if ((await tx.user.count({ where: activeDemoMains(now) })) >= cap) throw new HttpError(503, DEMO_FULL);
    }
    if (replaces) {
      const claimed = await tx.user.updateMany({ where: { id: replaces, isDemo: true, demoExpiresAt: { gt: now } }, data: { demoExpiresAt: new Date(0) } });
      if (!claimed.count) throw new HttpError(409, "This demo has already been reset. Reload the page.");
    }
    await tx.user.createMany({ data: users });
    await tx.group.createMany({ data: groups.map(g => ({ id: g.id, name: g.name, inviteCode: newInviteCode(), ownerId: G, createdAt: day(5, 1) })) });
    await tx.groupMember.createMany({ data: groups.flatMap(g => g.members.map(userId => ({ id: randomUUID(), groupId: g.id, userId, role: userId === G ? "OWNER" : "MEMBER" }))) });
    await tx.recurringExpense.createMany({ data: templateRows });
    await tx.expense.createMany({ data: expenseRows });
    await tx.expenseParticipant.createMany({ data: participantRows });
    await tx.settlement.createMany({ data: settlementRows });
    await tx.budget.createMany({ data: budgetRows });
    await tx.notification.createMany({ data: notificationRows });
  }, { maxWait: 15_000, timeout: 30_000 });

  return {
    key, galvinId: G, groupId: groups[0].id, userIds: users.map(x => x.id), expiresAt, ms: Date.now() - started,
    counts: { users: users.length, groups: groups.length, members: groups.reduce((a, g) => a + g.members.length, 0), expenses: expenseRows.length,
      participants: participantRows.length, settlements: settlementRows.length, templates: templateRows.length, budgets: budgetRows.length, notifications: notificationRows.length },
  };
}

/**
 * Deletes users and ALL their data: groups they own (with expenses, payments, templates, members), their
 * shares, payments, budgets and notifications. Refuses (throws, deletes nothing) if any affected group has a member
 * outside the set, and, unless allowNonDemo is set (db:demo's fixed local logins only), if any user is not a demo user.
 */
export async function deleteDemoUsers(prisma: PrismaClient, userIds: string[], { allowNonDemo = false } = {}) {
  if (!userIds.length) return 0;
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, isDemo: true, email: true } });
  if (!allowNonDemo && users.some(x => !x.isDemo)) throw new Error("Refusing to delete: not every user is a demo user");
  const ids = users.map(x => x.id), set = new Set(ids);
  const groups = await prisma.group.findMany({ where: { OR: [{ ownerId: { in: ids } }, { members: { some: { userId: { in: ids } } } }] }, select: { id: true, members: { select: { userId: true } } } });
  if (groups.some(g => g.members.some(m => !set.has(m.userId)))) throw new Error("Refusing to delete: a group has a member outside this workspace");
  const gids = groups.map(g => g.id);
  await prisma.$transaction([
    prisma.expense.deleteMany({ where: { OR: [{ groupId: { in: gids } }, { payerId: { in: ids } }] } }),
    prisma.expenseParticipant.deleteMany({ where: { userId: { in: ids } } }),
    prisma.settlement.deleteMany({ where: { OR: [{ groupId: { in: gids } }, { payerId: { in: ids } }, { receiverId: { in: ids } }] } }),
    prisma.recurringExpense.deleteMany({ where: { OR: [{ groupId: { in: gids } }, { payerId: { in: ids } }] } }),
    prisma.budget.deleteMany({ where: { userId: { in: ids } } }),
    prisma.notification.deleteMany({ where: { userId: { in: ids } } }),
    prisma.groupMember.deleteMany({ where: { OR: [{ groupId: { in: gids } }, { userId: { in: ids } }] } }),
    prisma.group.deleteMany({ where: { id: { in: gids } } }),
    prisma.user.deleteMany({ where: { id: { in: ids } } }),
  ]);
  return ids.length;
}

/** All users of the session workspace `key` (only demo users, by construction). */
export const workspaceUsers = (prisma: PrismaClient, key: string) =>
  prisma.user.findMany({ where: { isDemo: true, email: { endsWith: `-${key}@${DEMO_DOMAIN}` } }, select: { id: true } }).then(xs => xs.map(x => x.id));

/** Hourly: remove every expired session workspace. Only ever selects isDemo=true users. */
export async function cleanupExpiredDemos(prisma: PrismaClient, now = new Date()) {
  const expired = await prisma.user.findMany({ where: { isDemo: true, demoExpiresAt: { lt: now } }, select: { email: true } });
  const keys = [...new Set(expired.map(x => workspaceKeyOf(x.email)).filter((k): k is string => !!k))];
  let removed = 0;
  let workspaces = 0;
  for (const key of keys) {
    try { removed += await deleteDemoUsers(prisma, await workspaceUsers(prisma, key)); workspaces++; }
    catch (e) { console.error(`Demo cleanup of workspace ${key} failed:`, e); }
  }
  return { workspaces, users: removed };
}
