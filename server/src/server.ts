import { app } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { materialiseDue } from "./lib/recurring.js";

app.listen(Number(process.env.PORT) || 4000, () => console.log("FairSplit API running"));

// Recurring bills: create anything due now, then check every hour. Runs are idempotent (unique per template + month).
const runRecurring = () => materialiseDue(prisma)
  .then(n => { if (n) console.log(`Recurring bills: created ${n}`); })
  .catch(e => console.error("Recurring bills failed:", e));
runRecurring();
setInterval(runRecurring, 60 * 60 * 1000).unref();
