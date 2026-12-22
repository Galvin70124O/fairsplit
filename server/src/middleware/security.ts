import rateLimit from "express-rate-limit";
import type { Request } from "express";

/**
 * Login and register: 10 attempts per 15 minutes per IP (AUTH_RATE_LIMIT overrides the count, e.g. in tests).
 * Behind Render's proxy this relies on app.set("trust proxy", 1) so the real client IP is used.
 */
export const createAuthLimiter = (limit = Number(process.env.AUTH_RATE_LIMIT) || 10) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  keyGenerator: visitorKey,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait 15 minutes and try again." },
});

/** IPv4 as it is; IPv6 by its /64, which one visitor usually has to themselves and could otherwise rotate through. */
export function ipKey(ip = "") {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.split("::").map(part => (part ? part.split(":") : []));
  const groups = tail ? [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map(g => parseInt(g, 16).toString(16)).join(":");
}

/**
 * Who to count against a limit. On Render (which sets RENDER) requests arrive through Cloudflare and Render's own
 * proxies, so req.ip is one of theirs; Cloudflare overwrites cf-connecting-ip with the visitor's address.
 * Elsewhere nothing vouches for that header, so it is ignored.
 */
export const visitorKey = (req: Request) => ipKey((process.env.RENDER && req.get("cf-connecting-ip")) || req.ip);

const demoLimit = (limit: number, windowMs: number, message: string, skip?: (req: Request) => boolean) => rateLimit({
  windowMs, limit, skip, keyGenerator: visitorKey, standardHeaders: "draft-7", legacyHeaders: false, message: { error: message },
});
const MANY_DEMOS = "You've opened several demos already. Please wait and try again later, or create a free account.";
/**
 * Public "Try a demo" and demo reset: each writes a whole workspace, so only a few per hour per visitor (5 leaves
 * room for hostel friends behind one Wi-Fi). Starts also have a daily limit, so one address can't hold all the
 * slots. In memory: a restart clears it; the cap still holds.
 */
export const createDemoLimiter = () => demoLimit(5, 60 * 60 * 1000, MANY_DEMOS);
export const createDailyDemoLimiter = () => demoLimit(10, 24 * 60 * 60 * 1000, MANY_DEMOS);
/** Writes made with a demo token: nobody signed up for it, so it can't be used to fill the database. */
export const createDemoWriteLimiter = (limit = Number(process.env.DEMO_WRITE_LIMIT) || 100) => demoLimit(
  limit, 15 * 60 * 1000, "That's a lot of changes for a demo. Wait a few minutes.",
  req => ["GET", "HEAD", "OPTIONS"].includes(req.method) || !req.headers.authorization?.startsWith("Bearer "),
);

export const authLimiter = createAuthLimiter(); // after visitorKey is defined
