import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { createRouter } from "../lib/router.js";
import { HttpError } from "../middleware/errors.js";
import { firstOccurrenceFrom, materialiseDue, templateShares } from "../lib/recurring.js";

export const recurringRouter = createRouter();
recurringRouter.use(requireAuth);

/** Templates in a group (?groupId=) or the caller's personal ones, with next date, amount and the caller's share. */
recurringRouter.get("/", async (req, res) => {
  const { groupId } = z.object({ groupId: z.string().optional() }).parse(req.query);
  const userId = req.auth!.userId;
  if (groupId && !(await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } }))) throw new HttpError(404, "Group not found");
  await materialiseDue(prisma, groupId ? { groupId } : { userId });
  const templates = await prisma.recurringExpense.findMany({
    where: groupId ? { groupId } : { groupId: null, payerId: userId },
    include: { category: { select: { name: true } } }, orderBy: [{ active: "desc" }, { nextRunAt: "asc" }],
  });
  const names = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: templates.map(t => t.payerId) } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  res.json(templates.map(t => {
    const i = t.participantIds.indexOf(userId);
    return {
      id: t.id, description: t.description, amountCents: t.amountCents, dayOfMonth: t.dayOfMonth, nextRunAt: t.nextRunAt, active: t.active,
      splitMethod: t.splitMethod, category: t.category.name, payer: { id: t.payerId, name: names[t.payerId] ?? "Someone" },
      people: t.participantIds.length, myShareCents: i < 0 ? 0 : templateShares(t)[i], lastRunAt: t.lastRunAt,
    };
  }));
});

/** Only the payer or the owner of the template's group may change or delete it. */
async function editable(id: string, userId: string) {
  const t = await prisma.recurringExpense.findUnique({ where: { id }, include: { group: { select: { ownerId: true } } } });
  if (!t) throw new HttpError(404, "Recurring bill not found");
  if (t.payerId !== userId && t.group?.ownerId !== userId) throw new HttpError(403, "Only the payer or the group owner can change this recurring bill");
  return t;
}

recurringRouter.patch("/:id", async (req, res) => {
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const t = await editable(req.params.id, req.auth!.userId);
  // Resuming continues from the next future occurrence; months skipped while paused are not back-filled.
  const nextRunAt = active && t.nextRunAt < new Date() ? firstOccurrenceFrom(new Date(), t.dayOfMonth) : t.nextRunAt;
  res.json(await prisma.recurringExpense.update({ where: { id: t.id }, data: { active, nextRunAt } }));
});

// Deleting the template keeps the bills it already created (Expense.recurringExpense is SetNull).
recurringRouter.delete("/:id", async (req, res) => {
  const t = await editable(req.params.id, req.auth!.userId);
  await prisma.recurringExpense.delete({ where: { id: t.id } });
  res.status(204).end();
});
