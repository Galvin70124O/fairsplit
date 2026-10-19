import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { createRouter } from "../lib/router.js";
import { signToken } from "../lib/token.js";
import { HttpError } from "../middleware/errors.js";
import { buildDemoWorkspace, deleteDemoUsers, workspaceKeyOf, workspaceUsers } from "../lib/demoWorkspace.js";

export const demoRouter = createRouter();
demoRouter.use(requireAuth);

/** Demo users only: replace the caller's workspace with a fresh one (new 24-hour expiry) and return a new token. */
demoRouter.post("/reset", async (req, res) => {
  const me = await prisma.user.findUnique({ where: { id: req.auth!.userId }, select: { isDemo: true, email: true } });
  const key = me?.isDemo ? workspaceKeyOf(me.email) : null;
  if (!key) throw new HttpError(403, "Only demo workspaces can be reset");
  await deleteDemoUsers(prisma, await workspaceUsers(prisma, key));
  const ws = await buildDemoWorkspace(prisma, new Date());
  res.json({ token: signToken(ws.galvinId), expiresAt: ws.expiresAt });
});
