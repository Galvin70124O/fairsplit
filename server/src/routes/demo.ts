import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { createRouter } from "../lib/router.js";
import { signToken } from "../lib/token.js";
import { wholeNumber } from "../lib/env.js";
import { HttpError } from "../middleware/errors.js";
import { createDemoLimiter, createDemoStarts, createRefusedDemoLimiter, visitorKey } from "../middleware/security.js";
import { buildDemoWorkspace, deleteDemoUsers, workspaceKeyOf, workspaceUsers } from "../lib/demoWorkspace.js";

export const demoRouter = createRouter();
/** How many demo workspaces may exist at once (DEMO_MAX_ACTIVE; 0 turns the public demo off). */
const maxActive = () => wholeNumber("DEMO_MAX_ACTIVE", 30, 0);
const building = new Set<string>();
// shortcut: per process, fine for one Render instance. Each build holds a database connection, so cap how many wait.
const MAX_BUILDING = 3;
const starts = createDemoStarts();

/**
 * PUBLIC, no sign-in: a fresh sample workspace for "Try a demo". It reads nothing from the request body or query,
 * so nobody can choose a user, group or role. One build at a time per address, so a double click makes one demo.
 */
demoRouter.post("/", createRefusedDemoLimiter(), async (req, res) => {
  const who = visitorKey(req);
  if (building.has(who)) throw new HttpError(409, "Your demo is already being set up.");
  if (building.size >= MAX_BUILDING) throw new HttpError(503, "The demo is busy right now. Try again in a moment.");
  building.add(who);
  try {
    await starts.check(who); // the building set above keeps one address from passing this twice at once
    const ws = await buildDemoWorkspace(prisma, new Date(), { mode: "session", cap: maxActive() });
    await starts.count(who);
    res.status(201).json({ token: signToken(ws.galvinId), groupId: ws.groupId, expiresAt: ws.expiresAt });
  } finally { building.delete(who); }
});

demoRouter.use(requireAuth);

/** Demo users only: replace the caller's workspace with a fresh one (new 24-hour expiry) and return a new token. */
demoRouter.post("/reset", createDemoLimiter(), async (req, res) => {
  const me = await prisma.user.findUnique({ where: { id: req.auth!.userId }, select: { isDemo: true, email: true } });
  // Gone since sign-in was checked: another reset of this demo finished first and removed the old workspace.
  if (!me) throw new HttpError(409, "This demo has already been reset. Reload the page.");
  const key = me.isDemo ? workspaceKeyOf(me.email) : null;
  if (!key) throw new HttpError(403, "Only demo workspaces can be reset");
  const old = await workspaceUsers(prisma, key);
  // Build first: it claims the old workspace, so parallel resets can't each make a new one.
  const ws = await buildDemoWorkspace(prisma, new Date(), { mode: "session", replaces: req.auth!.userId });
  await deleteDemoUsers(prisma, old);
  res.json({ token: signToken(ws.galvinId), expiresAt: ws.expiresAt });
});
