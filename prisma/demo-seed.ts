/**
 * `npm run db:demo`: a persistent local demo workspace on the fixed logins galvin@, charan@, harish@, arjun@,
 * priya@, rahul@ and sneha@example.com (password123), dated relative to today.
 *
 * It uses the same buildDemoWorkspace() as the Admin page's per-session demos. Running it again first removes the
 * previous local workspace (those fixed users and everything they own), so nothing is ever duplicated.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { buildDemoWorkspace, deleteDemoUsers } from "../server/src/lib/demoWorkspace.js";
import { formatRupees, groupBalances } from "../server/src/lib/money.js";
import { assertLocalDatabase } from "../server/src/lib/dbGuard.js";

assertLocalDatabase(process.env.DATABASE_URL, "db:demo");
const prisma = new PrismaClient();
const EMAILS = ["galvin", "charan", "harish", "arjun", "priya", "rahul", "sneha"].map(n => `${n}@example.com`);

async function main() {
  const previous = await prisma.user.findMany({ where: { email: { in: EMAILS } }, select: { id: true } });
  // These fixed logins may be the non-demo users from `npm run db:seed`, so allowNonDemo is needed here (and only here).
  const removed = await deleteDemoUsers(prisma, previous.map(u => u.id), { allowNonDemo: true });
  const ws = await buildDemoWorkspace(prisma, new Date(), { mode: "seed", passwordHash: await bcrypt.hash("password123", 12) });
  console.log(`Removed ${removed} previous users. Built the demo workspace in ${ws.ms} ms:`, JSON.stringify(ws.counts));

  // Zero-sum check against what is actually in the database.
  const groups = await prisma.group.findMany({ where: { ownerId: ws.galvinId }, include: { expenses: { include: { participants: true } }, settlements: true } });
  let bad = false;
  for (const g of groups) {
    for (const e of g.expenses) if (e.participants.reduce((a, p) => a + p.shareCents, 0) !== e.amountCents) { bad = true; console.error(`FAIL ${g.name}: "${e.description}" shares don't add up`); }
    const net = groupBalances(g.expenses, g.settlements);
    const sum = Object.values(net).reduce((a, b) => a + b, 0);
    console.log(`${g.name}: ${g.expenses.length} expenses, ${g.settlements.length} payments | sum ${sum} | ${Object.values(net).map(v => formatRupees(v)).join(", ")}`);
    if (sum !== 0) { bad = true; console.error(`FAIL ${g.name}: balances sum to ${sum} paise, not 0`); }
  }
  if (bad) throw new Error("Demo data failed the zero-sum check");
}

main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
