import type { NextFunction, Request, Response } from "express";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** The request's origin: the Origin header, else the origin of the Referer. */
function originOf(req: Request) {
  const origin = req.get("Origin");
  if (origin) return origin;
  try { return new URL(req.get("Referer") ?? "").origin; } catch { return undefined; }
}

/**
 * CSRF protection for cookie sessions. Every state-changing /api request that isn't a demo Bearer request
 * (login, register and logout included) must carry "X-Requested-With: fairsplit" and come from an allowed
 * origin: CLIENT_URL (dev, cross-origin) or this server's own origin (production, and the Vite dev proxy).
 * A cross-site form can't set the header, and a cross-site fetch that sets it is stopped by CORS.
 * Bearer requests are exempt: no cookie is involved, and a Bearer token always wins over the cookie.
 */
export function csrf(req: Request, res: Response, next: NextFunction) {
  if (SAFE.has(req.method) || req.headers.authorization?.startsWith("Bearer ")) return next();
  const allowed = [process.env.CLIENT_URL || "http://localhost:5173", `${req.protocol}://${req.get("host")}`];
  const origin = originOf(req);
  if (req.get("X-Requested-With") !== "fairsplit" || !origin || !allowed.includes(origin)) {
    return res.status(403).json({ error: "This request was blocked. Reload the page and try again." });
  }
  next();
}
