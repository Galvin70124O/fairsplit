import type { Express } from "express";

/**
 * Service-worker kill switch. With SW_DISABLED=1 on the server:
 * - GET /sw.js answers with KILL_WORKER instead of the real worker. Browsers check /sw.js for updates on page loads,
 *   so every installed FairSplit worker is replaced by this one, which clears the caches and unregisters itself.
 * - GET /api/pwa says {serviceWorker:false}, so the app (src/install.ts) unregisters and clears caches right away too.
 * Read on every request, so changing the env var on Render (which restarts the service) is all it takes.
 */
export const swDisabled = () => process.env.SW_DISABLED === "1";

export const KILL_WORKER = `// FairSplit service worker kill switch (SW_DISABLED=1 on the server): clear caches, unregister, stay out of the way.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("fairsplit-")) await caches.delete(key);
  await self.registration.unregister();
})()));
`;

/** Registered before the static files and before the CSRF/auth middleware: public, no database. */
export function pwaRoutes(app: Express) {
  app.get("/api/pwa", (_req, res) => { res.set("Cache-Control", "no-store"); res.json({ serviceWorker: !swDisabled() }); });
  app.get("/sw.js", (_req, res, next) => {
    // The worker script must never come from an HTTP cache, or an update (or the kill switch) could be missed.
    res.set("Cache-Control", "no-cache");
    if (!swDisabled()) return next();
    res.type("application/javascript").send(KILL_WORKER);
  });
}
