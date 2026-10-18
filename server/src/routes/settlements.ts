import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { createRouter } from "../lib/router.js";
import { notify, rupees } from "../lib/notify.js";

export const settlementsRouter = createRouter();
settlementsRouter.use(requireAuth);

const load = (id: string) =>
  prisma.settlement.findUnique({ where: { id }, include: { group: { select: { name: true } }, receiver: { select: { name: true } } } });

// Only the receiver can confirm or reject, and only while the payment is still PENDING.
for (const action of ["confirm", "reject"] as const) {
  settlementsRouter.post(`/:id/${action}`, async (req, res) => {
    const s = await load(req.params.id);
    if (!s) return res.status(404).json({ error: "Payment not found" });
    if (s.receiverId !== req.auth!.userId) return res.status(403).json({ error: "Only the person who received this payment can do that" });
    if (s.status !== "PENDING") return res.status(409).json({ error: `This payment is already ${s.status.toLowerCase()}` });
    const now = new Date();
    const updated = await prisma.settlement.update({
      where: { id: s.id },
      data: action === "confirm" ? { status: "CONFIRMED", confirmedAt: now, settledAt: now } : { status: "REJECTED" },
    });
    await notify(s.payerId, `${s.receiver.name} ${action === "confirm" ? "confirmed" : "rejected"} your ${rupees(s.amountCents)} payment in ${s.group.name}.`);
    res.json(updated);
  });
}

// The payer can withdraw a payment they marked by mistake, but only before it is confirmed or rejected.
settlementsRouter.delete("/:id", async (req, res) => {
  const s = await prisma.settlement.findUnique({ where: { id: req.params.id }, include: { group: { select: { name: true } }, payer: { select: { name: true } } } });
  if (!s) return res.status(404).json({ error: "Payment not found" });
  if (s.payerId !== req.auth!.userId) return res.status(403).json({ error: "Only the payer can cancel this payment" });
  if (s.status !== "PENDING") return res.status(409).json({ error: "Only pending payments can be cancelled" });
  await prisma.settlement.delete({ where: { id: s.id } });
  // The receiver was asked to confirm it, so tell them it no longer needs confirming.
  await notify(s.receiverId, `${s.payer.name} cancelled the ${rupees(s.amountCents)} payment they marked in ${s.group.name}. Nothing to confirm.`);
  res.status(204).end();
});
