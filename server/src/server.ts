import { app } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { materialiseDue } from "./lib/recurring.js";
import { cleanupExpiredDemos } from "./lib/demoWorkspace.js";
import { jwtSecret } from "./lib/token.js";

jwtSecret(); // in production, stops here if the key is missing
app.listen(Number(process.env.PORT) || 4000, () => console.log("FairSplit API running"));

// Recurring bills: create anything due now, then check every hour. Runs are idempotent (unique per template + month).
const runRecurring = () => materialiseDue(prisma)
  .then(n => { if (n) console.log(`Recurring bills: created ${n}`); })
  .catch(e => console.error("Recurring bills failed:", e));
// Expired demo workspaces are removed with all their data. Only isDemo users are ever selected.
const runDemoCleanup = () => cleanupExpiredDemos(prisma)
  .then(r => { if (r.users) console.log(`Demo cleanup: removed ${r.workspaces} workspaces (${r.users} users)`); })
  .catch(e => console.error("Demo cleanup failed:", e));
const hourly = () => { runDemoCleanup().then(runRecurring); }; // in turn, so they never touch the same rows at once
hourly();
setInterval(hourly, 60 * 60 * 1000).unref();
