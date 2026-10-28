import { createRouter } from "../lib/router.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { buildSummary } from "../lib/insights/summary.js";
import { RefreshLimitError, createInsights, providerFromEnv } from "../lib/insights/tips.js";

/** The Overview "Insights" card: 3 tips from my own numbers (see lib/insights). Replaces the old /api/assistant stub. */
export const insightsRouter = createRouter();
insightsRouter.use(requireAuth);

// The provider is read from the environment on each generation, so setting or clearing AI_* on Render takes effect
// on the next restart without code changes. With nothing set, the rule-based tips are used.
const insights = createInsights({ summarize: userId => buildSummary(prisma, userId), provider: () => providerFromEnv(), log: m => console.warn(m) });

insightsRouter.get("/", async (req, res) => res.json(await insights.get(req.auth!.userId)));
insightsRouter.post("/refresh", async (req, res) => {
  try { res.json(await insights.refresh(req.auth!.userId)); }
  catch (e) { if (e instanceof RefreshLimitError) throw new HttpError(429, e.message); throw e; }
});
