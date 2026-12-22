import rateLimit, { MemoryStore, type Options } from "express-rate-limit";
import type { Request } from "express";
import { HttpError } from "./errors.js";

/**
 * Login and register: 10 attempts per 15 minutes per IP (AUTH_RATE_LIMIT overrides the count, e.g. in tests).
 * Counted per visitor (visitorKey below).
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
/** Demo reset: it writes a whole workspace, so only a few per hour per visitor. */
export const createDemoLimiter = () => demoLimit(5, 60 * 60 * 1000, MANY_DEMOS);

/** A whole number above 0 from the environment; anything else means the default. */
const positive = (value: string | undefined, fallback: number) => (/^[1-9]\d*$/.test(value ?? "") ? Number(value) : fallback);

/**
 * How many public demos one visitor has started: DEMO_STARTS_PER_HOUR (5, room for hostel friends behind one Wi-Fi)
 * and DEMO_STARTS_PER_DAY (10, so one address can't hold all the slots). The route counts a demo once it is built,
 * so refusals don't use up starts. Not the library's skipFailedRequests: that also gives the count back when the
 * visitor disconnects mid-build. In memory: a restart clears it; the cap on active demos still holds.
 */
export function createDemoStarts() {
  const store = (windowMs: number) => { const s = new MemoryStore(); s.init({ windowMs } as Options); return s; };
  const hour = store(60 * 60 * 1000), day = store(24 * 60 * 60 * 1000);
  return {
    /** Throws 429 when either limit is used up. */
    async check(key: string) {
      for (const [counter, limit] of [[hour, positive(process.env.DEMO_STARTS_PER_HOUR, 5)], [day, positive(process.env.DEMO_STARTS_PER_DAY, 10)]] as const) {
        const seen = await counter.get(key);
        // get() can return a window that has already ended.
        if (seen?.resetTime && seen.resetTime.getTime() > Date.now() && seen.totalHits >= limit) throw new HttpError(429, MANY_DEMOS);
      }
    },
    async count(key: string) { await hour.increment(key); await day.increment(key); },
  };
}

/** Looser than the start limits, and only for attempts that didn't start a demo, so refusals can't be hammered. */
export const createRefusedDemoLimiter = () => rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true, keyGenerator: visitorKey,
  standardHeaders: "draft-7", legacyHeaders: false, message: { error: MANY_DEMOS },
});
/** Writes made with a demo token: nobody signed up for it, so it can't be used to fill the database. */
export const createDemoWriteLimiter = (limit = Number(process.env.DEMO_WRITE_LIMIT) || 100) => demoLimit(
  limit, 15 * 60 * 1000, "That's a lot of changes for a demo. Wait a few minutes.",
  req => ["GET", "HEAD", "OPTIONS"].includes(req.method) || !req.headers.authorization?.startsWith("Bearer "),
);

export const authLimiter = createAuthLimiter(); // after visitorKey is defined
