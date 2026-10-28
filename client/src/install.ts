/**
 * Installable app (PWA): registers the service worker (public/sw.js) in production builds, and keeps Chrome's
 * beforeinstallprompt event for the "Add FairSplit to your home screen" hint (InstallHint.tsx).
 */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallEvent | undefined;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(fn => fn());

export const HINT_KEY = "fairsplit_install_hint"; // "dismissed" once closed or installed (localStorage)
export const hintDismissed = () => { try { return localStorage.getItem(HINT_KEY) === "dismissed"; } catch { return false; } };
export const dismissHint = () => { try { localStorage.setItem(HINT_KEY, "dismissed"); } catch { /* storage unavailable */ } changed(); };

/** Already running from the home screen (Android standalone window, or iOS's navigator.standalone). */
export const isInstalled = () =>
  (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches) || (navigator as any).standalone === true;
/** iPhone/iPad Safari has no install prompt; it needs Share → Add to Home Screen. (iPadOS reports itself as a Mac.) */
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const canPrompt = () => !!deferred;
export const onInstallChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** Shows Chrome's install dialog. Either answer counts as dealing with the hint. */
export async function promptInstall() {
  const e = deferred;
  if (!e) return;
  deferred = undefined;
  await e.prompt();
  await e.userChoice.catch(() => undefined);
  dismissHint();
}

export function initInstall() {
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e as InstallEvent; changed(); });
  window.addEventListener("appinstalled", () => { deferred = undefined; dismissHint(); });
  // Never in dev: Vite serves source files and hot updates that must not be cached.
  if (import.meta.env.PROD && "serviceWorker" in navigator) window.addEventListener("load", () => { syncServiceWorker(); });
}

/**
 * Registers the worker unless the server's kill switch is on (SW_DISABLED=1 makes GET /api/pwa answer
 * {serviceWorker:false}); then every FairSplit worker is unregistered and its caches cleared. If the check itself
 * fails (offline, server waking up), nothing changes. updateViaCache "none": update checks always reach the server.
 */
async function syncServiceWorker() {
  try {
    const r = await fetch("/api/pwa", { cache: "no-store" });
    if (!r.ok) return;
    const { serviceWorker } = await r.json();
    if (serviceWorker) { await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }); return; }
    for (const reg of await navigator.serviceWorker.getRegistrations()) await reg.unregister();
    for (const key of await caches.keys()) if (key.startsWith("fairsplit-")) await caches.delete(key);
  } catch { /* the app works without a service worker */ }
}
