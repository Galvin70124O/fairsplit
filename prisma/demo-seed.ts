/**
 * Realistic demo dataset for FairSplit: run with `npm run db:demo` (after `npm run db:seed`).
 *
 * Idempotent: every demo row has a stable id ("demo-…") and is upserted, so running it twice changes nothing.
 * Months are relative to today (the last 6 months, current month included), so the trend chart always has
 * six filled months. All amounts are integer paise and every share comes from calculateSplit, the same
 * function the API uses, so balances always sum to zero (checked at the end).
 */
import "dotenv/config";
import { PrismaClient, SplitMethod } from "@prisma/client";
import bcrypt from "bcryptjs";
import { calculateSplit, groupBalances, optimizeSettlements, formatRupees } from "../server/src/lib/money.js";
import { newInviteCode } from "../server/src/lib/inviteCode.js";

const LEGACY_CODES = ["ROOM-214-DEMO", "GOA-SEPT-DEMO", "FAIRSPLIT-DEMO"];

const prisma = new PrismaClient();
const r = (rupees: number) => Math.round(rupees * 100); // rupees -> paise

// Deterministic PRNG (mulberry32) so the "random" casual expenses are identical on every run.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Who = string; // user id
type Draft = {
  id: string; description: string; amountCents: number; category: string; payer: Who; date: Date;
  method: SplitMethod; people: Who[]; values?: number[]; // values: EXACT in paise, PERCENTAGE in %, SHARES as weights
};
type DemoSettlement = { id: string; payerId: Who; receiverId: Who; amountCents: number; status: "CONFIRMED" | "PENDING"; date: Date; reference: string };

const today = new Date();
const Y = today.getUTCFullYear(), M = today.getUTCMonth(), D = today.getUTCDate();
/** Date in the month `offset` months before the current one (0 = current), clamped so nothing lands in the future. */
function day(offset: number, d: number) {
  const date = new Date(Date.UTC(Y, M - offset, d));
  return offset === 0 && d > D ? new Date(Date.UTC(Y, M, D)) : date;
}
const monthName = (offset: number) => new Date(Date.UTC(Y, M - offset, 1)).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });

async function main() {
  // ---- Users ---------------------------------------------------------------------------------
  const hash = await bcrypt.hash("password123", 12);
  const names = ["Galvin", "Charan", "Harish", "Arjun", "Priya", "Rahul", "Sneha"];
  const u: Record<string, Who> = {};
  for (const name of names) {
    const email = `${name.toLowerCase()}@example.com`;
    // Clearly fake UPI IDs: "@fairsplit" is not a bank handle, so a real payment can't reach anyone.
    const upiId = `${name.toLowerCase()}.demo@fairsplit`;
    u[name] = (await prisma.user.upsert({ where: { email }, update: { upiId }, create: { name, email, passwordHash: hash, upiId } })).id;
  }
  const cat: Record<string, string> = {};
  for (const c of await prisma.category.findMany()) cat[c.name] = c.id;
  for (const need of ["Food", "Transport", "Entertainment", "Rent", "Projects", "Utilities"]) if (!cat[need]) throw new Error(`Missing category ${need}; run npm run db:seed first`);

  // ---- Groups --------------------------------------------------------------------------------
  // Demo groups are found by owner + name (or the old fixed code), so reruns never duplicate them.
  // Invite codes are random; the old guessable codes (e.g. FAIRSPLIT-DEMO) are replaced on the next run.
  async function group(legacyCode: string, name: string, members: Who[]) {
    const found = await prisma.group.findFirst({ where: { ownerId: u.Galvin, OR: [{ name }, { inviteCode: legacyCode }] } });
    const g = found
      ? await prisma.group.update({ where: { id: found.id }, data: { name, ...(LEGACY_CODES.includes(found.inviteCode) && { inviteCode: newInviteCode() }) } })
      : await prisma.group.create({ data: { name, inviteCode: newInviteCode(), ownerId: u.Galvin } });
    for (const userId of members) {
      await prisma.groupMember.upsert({
        where: { groupId_userId: { groupId: g.id, userId } }, update: {},
        create: { groupId: g.id, userId, role: userId === u.Galvin ? "OWNER" : "MEMBER" },
      });
    }
    return g;
  }
  const room = [u.Galvin, u.Arjun, u.Priya, u.Rahul, u.Sneha];
  const goa = [u.Galvin, u.Arjun, u.Rahul, u.Charan];
  const cse = [u.Galvin, u.Charan, u.Harish];
  const room214 = await group("ROOM-214-DEMO", "Room 214", room);
  const goaTrip = await group("GOA-SEPT-DEMO", "Goa Trip – Sept", goa);
  const cseTeam = await group("FAIRSPLIT-DEMO", "CSE Project Team", cse);

  // ---- Room 214: 6 months of history ----------------------------------------------------------
  const roomDrafts: Draft[] = [];
  const add = (d: Draft) => roomDrafts.push(d);
  const all = room;
  const without = (who: Who) => all.filter(x => x !== who);
  const electricity = [1840, 2120, 2580, 2460, 2210]; // offsets 5..1 (oldest first); summer months run the cooler
  const casualCount = [7, 8, 10, 8, 6];              // September is lighter: three of them were in Goa

  for (let offset = 5; offset >= 1; offset--) {
    const i = 5 - offset; // 0 = oldest month
    const rand = rng(214 + offset);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    const between = (lo: number, hi: number, step = 1) => Math.round((lo + rand() * (hi - lo)) / step) * step;
    const p = (k: number) => all[(i + k) % all.length]; // rotate who pays the fixed bills
    const tag = `demo-r214-m${offset}`;

    add({ id: `${tag}-rent`, description: `Room rent, ${monthName(offset)}`, amountCents: r(24000), category: "Rent", payer: p(2), date: day(offset, 2), method: "EQUAL", people: all });
    add({ id: `${tag}-wifi`, description: "ACT Fibernet, monthly plan", amountCents: r(1199), category: "Utilities", payer: u.Arjun, date: day(offset, 5), method: "EQUAL", people: all });
    add({ id: `${tag}-mess`, description: `Mess fee, ${monthName(offset)}`, amountCents: r(14000), category: "Food", payer: p(0), date: day(offset, 10), method: "EQUAL", people: all });
    add({ id: `${tag}-power`, description: "Electricity bill (BESCOM)", amountCents: r(electricity[i]), category: "Utilities", payer: p(3), date: day(offset, 22), method: "EQUAL", people: all });

    // Casual expenses: a deterministic mix of templates.
    const templates: (() => Omit<Draft, "id" | "date">)[] = [
      () => ({ description: "DMart groceries", amountCents: r(between(1000, 2500, 0.5)), category: "Food", payer: pick(all), method: "EQUAL", people: all }),
      () => { // food order, exact amounts per person, one or two people skipped it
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
    const used: string[] = [];
    for (let k = 0; k < casualCount[i]; k++) {
      const t = k < templates.length ? templates[k] : pick(templates);
      const e = t();
      used.push(e.description);
      add({ ...e, id: `${tag}-c${k}`, date: day(offset, 3 + Math.floor((k * 25) / casualCount[i]) + Math.floor(rand() * 2)) });
    }
    if (offset === 3) { // one month with a birthday and a deep clean split by percentage
      add({ id: `${tag}-cake`, description: "Birthday cake for Priya", amountCents: r(840), category: "Food", payer: u.Rahul, date: day(offset, 18), method: "EQUAL", people: without(u.Priya) });
      add({ id: `${tag}-clean`, description: "Room deep-cleaning service", amountCents: r(1500), category: "Utilities", payer: u.Galvin, date: day(offset, 25), method: "PERCENTAGE", people: all, values: [30, 20, 20, 15, 15] });
    }
  }

  // Current month, written out explicitly so the budget states are predictable:
  // Galvin's Food share ends near 85% of ₹6,000 and Entertainment goes over ₹1,000.
  const cur = "demo-r214-m0";
  const G = u.Galvin, A = u.Arjun, P = u.Priya, R = u.Rahul, S = u.Sneha;
  const current: Draft[] = [
    { id: `${cur}-rent`, description: `Room rent, ${monthName(0)}`, amountCents: r(24000), category: "Rent", payer: P, date: day(0, 1), method: "EQUAL", people: all },
    { id: `${cur}-c0`, description: "DMart groceries", amountCents: r(1846.5), category: "Food", payer: S, date: day(0, 3), method: "EQUAL", people: all },
    { id: `${cur}-wifi`, description: "ACT Fibernet, monthly plan", amountCents: r(1199), category: "Utilities", payer: A, date: day(0, 5), method: "EQUAL", people: all },
    { id: `${cur}-c1`, description: "Swiggy order, biryani", amountCents: r(1120), category: "Food", payer: G, date: day(0, 6), method: "EXACT", people: [G, A, R, S], values: [r(320), r(280), r(260), r(260)] },
    { id: `${cur}-c2`, description: "Uber to Majestic", amountCents: r(386), category: "Transport", payer: A, date: day(0, 8), method: "EQUAL", people: [A, G] },
    { id: `${cur}-mess`, description: `Mess fee, ${monthName(0)}`, amountCents: r(14000), category: "Food", payer: R, date: day(0, 10), method: "EQUAL", people: all },
    { id: `${cur}-c3`, description: "Movie night, PVR", amountCents: r(2040), category: "Entertainment", payer: G, date: day(0, 12), method: "EQUAL", people: without(P) },
    { id: `${cur}-c4`, description: "Pizza night, Domino's", amountCents: r(1560), category: "Food", payer: S, date: day(0, 13), method: "SHARES", people: all, values: [2, 1, 1, 1, 1] },
    { id: `${cur}-c5`, description: "DMart groceries", amountCents: r(2480), category: "Food", payer: G, date: day(0, 14), method: "EQUAL", people: all },
    { id: `${cur}-c6`, description: "Bowling at Smaaash", amountCents: r(3360), category: "Entertainment", payer: R, date: day(0, 15), method: "EQUAL", people: without(S) },
    { id: `${cur}-c7`, description: "Birthday cake for Sneha", amountCents: r(780), category: "Food", payer: A, date: day(0, 16), method: "EQUAL", people: without(S) },
    { id: `${cur}-c8`, description: "Zomato order, North Indian", amountCents: r(1084), category: "Food", payer: P, date: day(0, 17), method: "EXACT", people: [P, G, R], values: [r(384), r(420), r(280)] },
    { id: `${cur}-c9`, description: "Auto to campus", amountCents: r(140), category: "Transport", payer: G, date: day(0, 18), method: "EQUAL", people: [G, R] },
  ];
  roomDrafts.push(...current);

  // ---- CSE Project Team -----------------------------------------------------------------------
  const cseDrafts: Draft[] = [
    { id: "demo-cse-arduino", description: "Arduino Uno and sensor kit, Robu.in", amountCents: r(2349), category: "Projects", payer: u.Charan, date: day(1, 24), method: "EQUAL", people: cse },
    { id: "demo-cse-synopsis", description: "Printing, synopsis (3 copies)", amountCents: r(186), category: "Projects", payer: u.Harish, date: day(1, 29), method: "EQUAL", people: cse },
    { id: "demo-cse-chart", description: "Chart paper and markers", amountCents: r(240), category: "Projects", payer: u.Galvin, date: day(0, 7), method: "EQUAL", people: cse },
    { id: "demo-cse-wires", description: "Jumper wires and breadboard", amountCents: r(415), category: "Projects", payer: u.Harish, date: day(0, 13), method: "EQUAL", people: cse },
    { id: "demo-cse-cab", description: "Ola to the project expo", amountCents: r(612), category: "Transport", payer: u.Galvin, date: day(0, 16), method: "EQUAL", people: cse },
    { id: "demo-cse-binding", description: "Spiral binding, final report", amountCents: r(150), category: "Projects", payer: u.Charan, date: day(0, 17), method: "EQUAL", people: cse },
  ];

  // ---- Goa Trip – Sept (fully settled) -------------------------------------------------------
  const [g1, a1, r1, c1] = goa;
  const goaDrafts: Draft[] = [
    { id: "demo-goa-train-out", description: "Train to Madgaon, sleeper", amountCents: r(3180), category: "Transport", payer: r1, date: day(1, 5), method: "EQUAL", people: goa },
    { id: "demo-goa-hostel", description: "Zostel Anjuna, 2 nights", amountCents: r(5600), category: "Entertainment", payer: g1, date: day(1, 6), method: "EQUAL", people: goa },
    { id: "demo-goa-scooter", description: "Scooter rental, 2 Activas for 3 days", amountCents: r(2400), category: "Transport", payer: a1, date: day(1, 6), method: "EQUAL", people: goa },
    { id: "demo-goa-dinner1", description: "Dinner at Britto's, Baga", amountCents: r(2860), category: "Food", payer: c1, date: day(1, 6), method: "EXACT", people: goa, values: [r(680), r(860), r(640), r(680)] },
    { id: "demo-goa-fuel", description: "Petrol for the scooters", amountCents: r(600), category: "Transport", payer: r1, date: day(1, 7), method: "EQUAL", people: goa },
    { id: "demo-goa-fort", description: "Fort Aguada entry and parking", amountCents: r(240), category: "Entertainment", payer: g1, date: day(1, 7), method: "EQUAL", people: goa },
    { id: "demo-goa-thali", description: "Seafood thali, Calangute", amountCents: r(1940), category: "Food", payer: a1, date: day(1, 7), method: "EQUAL", people: goa },
    { id: "demo-goa-parasail", description: "Parasailing at Baga", amountCents: r(3600), category: "Entertainment", payer: a1, date: day(1, 8), method: "EXACT", people: goa, values: [r(1500), r(1500), r(300), r(300)] },
    { id: "demo-goa-breakfast", description: "Breakfast at Artjuna Cafe", amountCents: r(1180), category: "Food", payer: c1, date: day(1, 8), method: "EQUAL", people: goa },
    { id: "demo-goa-train-back", description: "Train back to Bengaluru, sleeper", amountCents: r(3180), category: "Transport", payer: r1, date: day(1, 8), method: "EQUAL", people: goa },
  ];

  // ---- Shares via calculateSplit, then write expenses (upsert by stable id) ------------------
  type Ledger = { payerId: Who; amountCents: number; participants: { userId: Who; shareCents: number }[]; date: Date };
  function ledger(d: Draft): Ledger & { stored: number[]; shares: number[] } {
    const raw = d.method === "EQUAL" ? d.people.map(() => 1) : d.values!;
    const shares = calculateSplit(d.amountCents, d.method, raw);
    if (shares.reduce((a, b) => a + b, 0) !== d.amountCents) throw new Error(`Shares don't add up for ${d.id}`);
    // Same `value` encoding as the API: EXACT paise, PERCENTAGE/SHARES hundredths, EQUAL 1.
    const stored = raw.map(v => (d.method === "PERCENTAGE" || d.method === "SHARES" ? Math.round(v * 100) : v));
    return { payerId: d.payer, amountCents: d.amountCents, date: d.date, participants: d.people.map((userId, i) => ({ userId, shareCents: shares[i] })), stored, shares };
  }
  async function writeExpenses(groupId: string, drafts: Draft[]) {
    for (const d of drafts) {
      const l = ledger(d);
      const participants = d.people.map((userId, i) => ({ userId, shareCents: l.shares[i], value: l.stored[i] }));
      const data = { description: d.description, amountCents: d.amountCents, date: d.date, categoryId: cat[d.category], groupId, payerId: d.payer, splitMethod: d.method };
      await prisma.expense.upsert({
        where: { id: d.id },
        create: { id: d.id, ...data, participants: { create: participants } },
        update: { ...data, participants: { deleteMany: {}, create: participants } },
      });
    }
    return drafts.map(ledger);
  }

  // ---- Settlements ---------------------------------------------------------------------------
  let refSeed = rng(4242);
  const upiRef = () => "4" + Array.from({ length: 11 }, () => Math.floor(refSeed() * 10)).join("");
  /** Settle balances as of `cutoff`, rounded down to ₹100 per payment, dated `on`. */
  function settleUpTo(ledgers: Ledger[], prior: DemoSettlement[], cutoff: Date, on: Date, tag: string, roundTo = 10000): DemoSettlement[] {
    const net = groupBalances(ledgers.filter(l => l.date <= cutoff), prior.map(s => ({ ...s, status: "CONFIRMED" })));
    return optimizeSettlements(net)
      .map((t, k) => ({ id: `${tag}-${k}`, payerId: t.from, receiverId: t.to, amountCents: Math.floor(t.amountCents / roundTo) * roundTo, status: "CONFIRMED" as const, date: on, reference: upiRef() }))
      .filter(s => s.amountCents >= Math.min(roundTo, 10000)); // skip token payments under ₹100 when rounding; keep every paisa when settling exactly
  }

  const roomLedgers = roomDrafts.map(ledger);
  const roomSettlements: DemoSettlement[] = [];
  // Roommates settle every couple of months (end of the 5th and 3rd months back), then once mid-month now.
  for (const offset of [4, 2]) {
    const monthEnd = new Date(Date.UTC(Y, M - offset + 1, 0));
    roomSettlements.push(...settleUpTo(roomLedgers, roomSettlements, monthEnd, day(offset - 1, 3 + (offset % 3)), `demo-r214-s${offset}`));
  }
  roomSettlements.push(...settleUpTo(roomLedgers, roomSettlements, day(0, 10), day(0, 11), "demo-r214-s0"));
  // One payment to Galvin still waiting for him to confirm.
  const after = groupBalances(roomLedgers, roomSettlements.map(s => ({ ...s, status: "CONFIRMED" })));
  const toGalvin = optimizeSettlements(after).filter(t => t.to === G).sort((a, b) => b.amountCents - a.amountCents)[0];
  if (!toGalvin) throw new Error("Expected someone to owe Galvin in Room 214 this month");
  const pending: DemoSettlement = { id: "demo-r214-pending", payerId: toGalvin.from, receiverId: G, amountCents: Math.floor(toGalvin.amountCents / 1000) * 1000, status: "PENDING", date: day(0, 18), reference: upiRef() };
  roomSettlements.push(pending);

  const goaLedgers = goaDrafts.map(ledger);
  const goaSettlements = settleUpTo(goaLedgers, [], day(1, 30), day(1, 10), "demo-goa-s", 1); // exact to the paisa: fully settled

  async function writeSettlements(groupId: string, list: DemoSettlement[]) {
    for (const s of list) {
      const confirmedAt = s.status === "CONFIRMED" ? new Date(s.date.getTime() + 6 * 3600e3) : null;
      const data = { groupId, payerId: s.payerId, receiverId: s.receiverId, amountCents: s.amountCents, status: s.status, method: "UPI", reference: s.reference, createdAt: s.date, confirmedAt, settledAt: confirmedAt };
      await prisma.settlement.upsert({ where: { id: s.id }, create: { id: s.id, ...data }, update: data });
    }
  }

  await writeExpenses(room214.id, roomDrafts);
  await writeExpenses(goaTrip.id, goaDrafts);
  await writeExpenses(cseTeam.id, cseDrafts);
  await writeSettlements(room214.id, roomSettlements);

  // ---- Recurring templates for Room 214's fixed bills, linked to the months already above ----
  // Each existing bill gets (recurringExpenseId, recurringPeriod), so the scheduler treats those months as done
  // and only creates next month's bill. Stable ids keep this idempotent.
  const templates = [
    { id: "demo-rec-rent", key: "rent", description: "Room rent", amountCents: r(24000), category: "Rent", payer: P, day: 1 },
    { id: "demo-rec-wifi", key: "wifi", description: "ACT Fibernet, monthly plan", amountCents: r(1199), category: "Utilities", payer: A, day: 5 },
    { id: "demo-rec-mess", key: "mess", description: "Mess fee", amountCents: r(14000), category: "Food", payer: R, day: 10 },
  ];
  const periods = [0, 1, 2, 3, 4, 5].map(o => new Date(Date.UTC(Y, M - o, 1)).toISOString().slice(0, 7));
  for (const t of templates) {
    const data = {
      description: t.description, amountCents: t.amountCents, frequency: "MONTHLY" as const, startDate: day(5, t.day), dayOfMonth: t.day,
      nextRunAt: new Date(Date.UTC(Y, M + 1, t.day)), splitMethod: "EQUAL" as const, groupId: room214.id, categoryId: cat[t.category],
      payerId: t.payer, participantIds: all, participantValues: all.map(() => 1), active: true,
    };
    await prisma.recurringExpense.upsert({ where: { id: t.id }, create: { id: t.id, ...data }, update: data });
    // A bill the scheduler created for one of these months would clash with the demo bill: remove it first.
    await prisma.expense.deleteMany({ where: { recurringExpenseId: t.id, recurringPeriod: { in: periods }, NOT: { id: { startsWith: "demo-" } } } });
    for (let o = 0; o <= 5; o++) {
      const id = `demo-r214-m${o}-${t.key}`;
      const e = await prisma.expense.findUnique({ where: { id }, select: { date: true } });
      if (e) await prisma.expense.update({ where: { id }, data: { recurringExpenseId: t.id, recurringPeriod: e.date.toISOString().slice(0, 7) } });
    }
  }
  await writeSettlements(goaTrip.id, goaSettlements);

  // The seeded "Project supplies" belongs in Projects.
  await prisma.expense.updateMany({ where: { groupId: cseTeam.id, description: "Project supplies" }, data: { categoryId: cat.Projects } });

  // Remove demo rows a previous run created that this run no longer generates (keeps reruns exact).
  const expenseIds = [...roomDrafts, ...goaDrafts, ...cseDrafts].map(d => d.id);
  const settlementIds = [...roomSettlements, ...goaSettlements].map(s => s.id);
  await prisma.expense.deleteMany({ where: { id: { startsWith: "demo-", notIn: expenseIds } } });
  await prisma.settlement.deleteMany({ where: { id: { startsWith: "demo-", notIn: settlementIds } } });

  // ---- Budgets for Galvin, current month -----------------------------------------------------
  const month = new Date(Date.UTC(Y, M, 1));
  const budgets: [string, number][] = [["Food", 6000], ["Transport", 1500], ["Entertainment", 1000], ["Utilities", 1200]];
  for (const [name, rupees] of budgets) {
    await prisma.budget.upsert({
      where: { userId_categoryId_month: { userId: G, categoryId: cat[name], month } },
      update: { limitCents: r(rupees) }, create: { userId: G, categoryId: cat[name], month, limitCents: r(rupees) },
    });
  }

  // ---- Notifications that match the data (stable ids, so no duplicates) -----------------------
  const myShare = await prisma.expenseParticipant.findMany({ where: { userId: G, expense: { date: { gte: month } } }, include: { expense: { select: { categoryId: true } } } });
  const spent = (name: string) => myShare.filter(p => p.expense.categoryId === cat[name]).reduce((a, p) => a + p.shareCents, 0);
  const notes: { id: string; type: "BUDGET_WARNING" | "SETTLEMENT_REMINDER"; message: string; createdAt: Date }[] = [];
  for (const [name, rupees] of budgets) {
    const pct = Math.round((spent(name) / r(rupees)) * 100);
    if (pct >= 80) notes.push({ id: `demo-n-budget-${name.toLowerCase()}`, type: "BUDGET_WARNING", message: `You've reached ${pct}% of your ${name} budget.`, createdAt: day(0, 15) });
  }
  const payerName = names.find(n => u[n] === pending.payerId)!;
  notes.push({ id: "demo-n-pending", type: "SETTLEMENT_REMINDER", createdAt: day(0, 18),
    message: `${payerName} marked ${formatRupees(pending.amountCents)} as paid to you in Room 214 (UPI, ref ${pending.reference}). Confirm it on the group page.` });
  for (const s of roomSettlements.filter(s => s.status === "CONFIRMED" && s.payerId === G && s.date >= month)) {
    notes.push({ id: `demo-n-${s.id}`, type: "SETTLEMENT_REMINDER", createdAt: s.date,
      message: `${names.find(n => u[n] === s.receiverId)} confirmed your ${formatRupees(s.amountCents)} payment in Room 214.` });
  }
  for (const n of notes) await prisma.notification.upsert({ where: { id: n.id }, create: { ...n, userId: G }, update: { message: n.message, createdAt: n.createdAt } });
  await prisma.notification.deleteMany({ where: { id: { startsWith: "demo-n-", notIn: notes.map(n => n.id) } } });

  // ---- Zero-sum check against what is actually in the database --------------------------------
  const groups = await prisma.group.findMany({ include: { expenses: { include: { participants: true } }, settlements: true } });
  let bad = false;
  for (const g of groups) {
    for (const e of g.expenses) {
      const total = e.participants.reduce((a, p) => a + p.shareCents, 0);
      if (total !== e.amountCents) { bad = true; console.error(`FAIL ${g.name}: "${e.description}" shares ${total} != ${e.amountCents}`); }
    }
    const net = groupBalances(g.expenses, g.settlements);
    const sum = Object.values(net).reduce((a, b) => a + b, 0);
    const shown = Object.entries(net).map(([id, v]) => `${names.find(n => u[n] === id) ?? id} ${formatRupees(v)}`).join(", ");
    console.log(`${g.name}: ${g.expenses.length} expenses, ${g.settlements.length} payments | ${shown} | sum ${sum}`);
    if (sum !== 0) { bad = true; console.error(`FAIL ${g.name}: balances sum to ${sum} paise, not 0`); }
  }
  console.log("Galvin this month:", budgets.map(([n, l]) => `${n} ${formatRupees(spent(n))} of ${formatRupees(r(l))} (${Math.round((spent(n) / r(l)) * 100)}%)`).join("; "));
  if (bad) throw new Error("Demo data failed the zero-sum check");
}

main()
  .catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
