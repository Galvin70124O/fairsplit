import type { Prisma, PrismaClient, RecurringExpense } from "@prisma/client";
import { calculateSplit, formatRupees } from "./money.js";

/** "YYYY-MM" of a date (UTC), the per-template idempotency key stored on each generated expense. */
export const periodOf = (d: Date) => d.toISOString().slice(0, 7);

/** The occurrence after `date`: same dayOfMonth, next month (UTC midnight). dayOfMonth is 1-28 so it always exists. */
export function nextOccurrence(date: Date, dayOfMonth: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, dayOfMonth));
}
/** First occurrence on or after `from`. */
export function firstOccurrenceFrom(from: Date, dayOfMonth: number) {
  const same = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), dayOfMonth));
  return same.getTime() >= Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()) ? same : nextOccurrence(same, dayOfMonth);
}

/** Template values are stored like ExpenseParticipant.value; calculateSplit wants EXACT paise, %, or weights. */
export function templateShares(t: Pick<RecurringExpense, "amountCents" | "splitMethod" | "participantValues" | "participantIds">) {
  const raw = t.participantValues.length === t.participantIds.length
    ? t.participantValues.map(v => (t.splitMethod === "PERCENTAGE" || t.splitMethod === "SHARES" ? v / 100 : v))
    : t.participantIds.map(() => 1);
  return calculateSplit(t.amountCents, t.splitMethod === "CUSTOM" ? "EXACT" : t.splitMethod, raw);
}

const isUnique = (e: any) => e?.code === "P2002";

/**
 * Creates every bill that is due (nextRunAt <= now) for active templates, optionally limited to one group
 * or one user's templates. Safe to run concurrently and repeatedly: each bill carries
 * (recurringExpenseId, recurringPeriod), which is unique, so a racing duplicate fails on insert and is
 * skipped; nextRunAt only moves forward from the occurrence that was just handled.
 * Returns the number of bills created by this call.
 */
export async function materialiseDue(prisma: PrismaClient, opts: { now?: Date; groupId?: string; userId?: string } = {}) {
  const now = opts.now ?? new Date();
  const where: Prisma.RecurringExpenseWhereInput = {
    active: true, nextRunAt: { lte: now },
    ...(opts.groupId && { groupId: opts.groupId }),
    ...(opts.userId && { OR: [{ payerId: opts.userId }, { participantIds: { has: opts.userId } }] }),
  };
  let created = 0;
  for (const t of await prisma.recurringExpense.findMany({ where, include: { group: { select: { name: true, members: { select: { userId: true } } } } } })) {
    // One bad template must not stop everyone else's bills.
    try {
      let due = t.nextRunAt;
      for (let guard = 0; due <= now && guard < 24; guard++) {
        // Everyone on the bill must still be in the group; otherwise pause instead of guessing a new split.
        const members = new Set(t.group?.members.map(m => m.userId) ?? [t.payerId]);
        if (t.groupId && ![t.payerId, ...t.participantIds].every(id => members.has(id))) {
          await prisma.recurringExpense.update({ where: { id: t.id }, data: { active: false } });
          await prisma.notification.create({ data: { userId: t.payerId, type: "RECURRING_EXPENSE", message: `"${t.description}" was paused because someone on the bill left ${t.group?.name ?? "the group"}.` } });
          break;
        }
        const period = periodOf(due), next = nextOccurrence(due, t.dayOfMonth);
        const shares = templateShares(t);
        try {
          await prisma.$transaction([
            prisma.expense.create({
              data: {
                description: t.description, amountCents: t.amountCents, date: due, categoryId: t.categoryId, groupId: t.groupId, payerId: t.payerId,
                splitMethod: t.splitMethod, recurringExpenseId: t.id, recurringPeriod: period,
                participants: { create: t.participantIds.map((userId, i) => ({ userId, shareCents: shares[i], value: t.participantValues[i] ?? 1 })) },
              },
            }),
            prisma.recurringExpense.updateMany({ where: { id: t.id, nextRunAt: due }, data: { nextRunAt: next, lastRunAt: now } }),
          ]);
          created++;
          const notify = [...new Set([t.payerId, ...t.participantIds])];
          await prisma.notification.createMany({ data: notify.map(userId => ({ userId, type: "RECURRING_EXPENSE" as const,
            message: `${t.description} (${formatRupees(t.amountCents)}) was added${t.group ? ` to ${t.group.name}` : ""} as the monthly bill for ${due.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}.` })) });
        } catch (e) {
          if (!isUnique(e)) throw e;
          // Someone else created this month's bill first: just make sure the template moves past it.
          await prisma.recurringExpense.updateMany({ where: { id: t.id, nextRunAt: due }, data: { nextRunAt: next } });
        }
        due = next;
      }
    } catch (e) {
      console.error(`Recurring bill ${t.id} failed:`, e);
    }
  }
  return created;
}
