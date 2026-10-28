// FairSplit service worker (registered by src/install.ts in production builds only).
// Caches ONLY static files that hold no user data: the hashed build output (/assets: JS, CSS, fonts) and the icons.
// Never /api (per-user data, Cache-Control: no-store) and never pages: HTML is always fetched from the network, so a
// new deploy shows up on the next load, and the session cookie never meets a cache. Offline, pages get offline.html.
// Replaced with a per-build id by vite.config.ts, so every deploy changes this file: the browser installs the new
// worker, skipWaiting + clients.claim put it in charge at once, and activate deletes the previous build's cache.
// The server can replace this whole file with a kill switch (SW_DISABLED=1, server/src/lib/pwa.ts).
const VERSION = "__BUILD_ID__";
const CACHE = `fairsplit-static-${VERSION}`;
// Files the offline page needs, plus the manifest and an icon. Served network-first, so updates still arrive.
const SHELL = ["/offline.html", "/theme-init.js", "/manifest.webmanifest", "/icons/icon-192.png"];
const MAX_ASSETS = 80; // old deploys' hashed files are dropped, oldest first

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("fairsplit-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const cacheable = res => res.ok && res.type === "basic" && !/no-store|private/.test(res.headers.get("Cache-Control") || "");

async function trim(cache) {
  const keys = (await cache.keys()).filter(r => !SHELL.includes(new URL(r.url).pathname));
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map(k => cache.delete(k)));
}

/** Hashed files never change under the same name: the cache answers first. */
async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (cacheable(res)) { await cache.put(req, res.clone()); trim(cache); }
  return res;
}
async function networkFirst(req) {
  try {
    const res = await fetch(req);
    if (cacheable(res)) (await caches.open(CACHE)).put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await caches.match(req);
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/health") return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
  } else if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req));
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith(networkFirst(req));
  }
});
