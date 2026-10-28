import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { createRouter } from "../lib/router.js";
import { requireAdmin } from "../lib/admin.js";
import { signToken } from "../lib/token.js";
import { HttpError } from "../middleware/errors.js";
import { DEMO_DOMAIN, buildDemoWorkspace, deleteDemoUsers, workspaceKeyOf, workspaceUsers } from "../lib/demoWorkspace.js";

/** Admin-only routes; everyone else gets 404 from requireAdmin. */
export const adminRouter = createRouter();
adminRouter.use(requireAuth, requireAdmin);

/** Real usage only: demo users and everything they own are excluded. */
adminRouter.get("/stats", async (_req, res) => {
  const real = { isDemo: false };
  const [users, groups, expenses, settlements, activeDemos, receipts] = await Promise.all([
    prisma.user.count({ where: real }),
    prisma.group.count({ where: { owner: real } }),
    prisma.expense.count({ where: { payer: real } }),
    prisma.settlement.count({ where: { payer: real } }),
    prisma.user.count({ where: { isDemo: true, email: { startsWith: "demo-", endsWith: `@${DEMO_DOMAIN}` }, demoExpiresAt: { gt: new Date() } } }),
    // Receipt photos live in Postgres, so they count against Neon's 1 GB free storage: all of them, demo ones too.
    prisma.receipt.aggregate({ _count: true, _sum: { size: true } }),
  ]);
  res.json({ users, groups, expenses, settlements, activeDemos, receipts: { count: receipts._count, bytes: receipts._sum.size ?? 0 } });
});

/** Creates a fresh, isolated demo workspace and returns a token that signs in as its main user. */
adminRouter.post("/demo", async (_req, res) => {
  const ws = await buildDemoWorkspace(prisma, new Date());
  res.status(201).json({ token: signToken(ws.galvinId), userId: ws.galvinId, expiresAt: ws.expiresAt, counts: ws.counts, ms: ws.ms });
});

adminRouter.get("/demos", async (_req, res) => {
  const mains = await prisma.user.findMany({
    where: { isDemo: true, email: { startsWith: "demo-", endsWith: `@${DEMO_DOMAIN}` } },
    select: { id: true, name: true, email: true, createdAt: true, demoExpiresAt: true, _count: { select: { groupsOwned: true, expensesPaid: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json(mains.map(m => ({ userId: m.id, name: m.name, email: m.email, createdAt: m.createdAt, expiresAt: m.demoExpiresAt, groups: m._count.groupsOwned })));
});

adminRouter.delete("/demos/:userId", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.userId }, select: { isDemo: true, email: true } });
  const key = user?.isDemo ? workspaceKeyOf(user.email) : null;
  if (!key) throw new HttpError(404, "Demo workspace not found");
  const removed = await deleteDemoUsers(prisma, await workspaceUsers(prisma, key));
  res.json({ removedUsers: removed });
});
