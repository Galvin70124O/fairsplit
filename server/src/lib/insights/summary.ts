import type { PrismaClient } from "@prisma/client";
import { groupBalances } from "../money.js";
import { templateShares } from "../recurring.js";

/**
 * Everything the Insights tips may use: MY numbers only, and nothing that could name anyone. Category names come from
 * the fixed Category table. Expense descriptions, group names, notes and every other person's name or email are left
 * out on purpose, because free text like "Rahul's birthday" would leak who someone is. This object is what an AI
 * provider would receive. Amounts are paise, months are UTC (like budgets).
 */
export type Summary = {
  month: string;              // "2026-10"
  dayOfMonth: number;
  daysInMonth: number;
  totals: { thisMonthCents: number; avgLast3Cents: number };
  categories: { category: string; thisMonthCents: number; avgLast3Cents: number }[];
  budgets: { category: string; limitCents: number; spentCents: number }[];
  recurring: { category: string; myShareCents: number; dayOfMonth: number }[];
  balances: { owedToMeCents: number; iOweCents: number; groups: number };
};

export async function buildSummary(prisma: PrismaClient, userId: string, now = new Date()): Promise<Summary> {
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const start = new Date(Date.UTC(y, m, 1)), from = new Date(Date.UTC(y, m - 3, 1)), end = new Date(Date.UTC(y, m + 1, 1));
  const [shares, budgets, templates, memberships] = await Promise.all([
    prisma.expenseParticipant.findMany({ where: { userId, expense: { date: { gte: from, lt: end } } }, select: { shareCents: true, expense: { select: { date: true, category: { select: { name: true } } } } } }),
    prisma.budget.findMany({ where: { userId, month: start }, select: { limitCents: true, category: { select: { name: true } } } }),
    prisma.recurringExpense.findMany({ where: { active: true, participantIds: { has: userId } } }),
    prisma.groupMember.findMany({ where: { userId }, select: { groupId: true } }),
  ]);

  const cat = new Map<string, { now: number; before: number }>();
  for (const s of shares) {
    const name = s.expense.category.name, row = cat.get(name) ?? { now: 0, before: 0 };
    if (s.expense.date >= start) row.now += s.shareCents; else row.before += s.shareCents;
    cat.set(name, row);
  }
  const categories = [...cat].map(([category, r]) => ({ category, thisMonthCents: r.now, avgLast3Cents: Math.round(r.before / 3) }))
    .sort((a, b) => b.thisMonthCents + b.avgLast3Cents - (a.thisMonthCents + a.avgLast3Cents));

  // Net balance per group (expenses + confirmed payments), like the group pages: positive is owed to me.
  const groupIds = memberships.map(g => g.groupId);
  const [expenses, settlements] = groupIds.length ? await Promise.all([
    prisma.expense.findMany({ where: { groupId: { in: groupIds } }, select: { groupId: true, payerId: true, amountCents: true, participants: { select: { userId: true, shareCents: true } } } }),
    prisma.settlement.findMany({ where: { groupId: { in: groupIds }, status: "CONFIRMED" }, select: { groupId: true, payerId: true, receiverId: true, amountCents: true, status: true } }),
  ]) : [[], []];
  let owedToMeCents = 0, iOweCents = 0;
  for (const id of groupIds) {
    const b = groupBalances(expenses.filter(e => e.groupId === id), settlements.filter(s => s.groupId === id))[userId] ?? 0;
    if (b > 0) owedToMeCents += b; else iOweCents -= b;
  }

  const categoryOf = new Map((await prisma.category.findMany({ select: { id: true, name: true } })).map(c => [c.id, c.name]));
  return {
    month: start.toISOString().slice(0, 7),
    dayOfMonth: now.getUTCDate(),
    daysInMonth: new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
    totals: { thisMonthCents: categories.reduce((a, c) => a + c.thisMonthCents, 0), avgLast3Cents: categories.reduce((a, c) => a + c.avgLast3Cents, 0) },
    categories,
    budgets: budgets.map(b => ({ category: b.category.name, limitCents: b.limitCents, spentCents: cat.get(b.category.name)?.now ?? 0 })),
    recurring: templates.map(t => ({ category: categoryOf.get(t.categoryId) ?? "Other", myShareCents: templateShares(t)[t.participantIds.indexOf(userId)] ?? 0, dayOfMonth: t.dayOfMonth })),
    balances: { owedToMeCents, iOweCents, groups: groupIds.length },
  };
}
