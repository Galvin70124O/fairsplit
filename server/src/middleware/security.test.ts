import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import { createAuthLimiter, createDemoLimiter, createDemoWriteLimiter, createRefusedDemoLimiter, ipKey, visitorKey } from "./security.js";
import { errors } from "./errors.js";

describe("auth rate limit", () => {
  it("allows the limit, then answers 429 with a friendly JSON error", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use("/login", createAuthLimiter(3), (_req, res) => res.json({ ok: true }));
    for (let i = 0; i < 3; i++) expect((await request(app).post("/login")).status).toBe(200);
    const blocked = await request(app).post("/login");
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many attempts. Please wait 15 minutes and try again." });
    expect(blocked.headers["retry-after"]).toBeDefined();
    // Another client IP (via the proxy header) has its own allowance.
    expect((await request(app).post("/login").set("X-Forwarded-For", "203.0.113.9")).status).toBe(200);
  });
});

describe("limits set in the environment", () => {
  const limitFrom = async (make: () => express.RequestHandler) => {
    const r = await request(express().post("/", make(), (_q, res) => { res.sendStatus(200); })).post("/").set("Authorization", "Bearer x");
    return Number(/limit=([^,]+)/.exec(String(r.headers.ratelimit))?.[1]);
  };
  it.each([
    ["AUTH_RATE_LIMIT", () => createAuthLimiter(), 10],
    ["DEMO_WRITE_LIMIT", () => createDemoWriteLimiter(), 100],
  ])("%s must be a whole number above 0, else the default with a warning", async (name, make, fallback) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const bad of ["Infinity", "-5", "2.5", "0", "ten", "1e9"]) {
        warn.mockClear();
        vi.stubEnv(name, bad);
        expect([bad, await limitFrom(make)]).toEqual([bad, fallback]);
        expect(warn.mock.calls.flat().join()).toMatch(new RegExp(`${name}.*${fallback}`));
      }
      vi.stubEnv(name, "7");
      expect(await limitFrom(make)).toBe(7);
    } finally { vi.unstubAllEnvs(); warn.mockRestore(); }
  });
});

describe("error responses", () => {
  const app = express();
  app.use(express.json({ limit: "1kb" }));
  app.post("/boom", () => { throw Object.assign(new TypeError("secret internal detail"), { stack: "at db.ts:42" }); });
  app.post("/prisma", () => { const e: any = new (class PrismaClientUnknownRequestError extends Error {})("connection to db-host.internal:5432 failed"); throw e; });
  app.post("/mine", () => { throw new Error("Exact amounts must equal the expense amount"); });
  app.post("/echo", (req, res) => res.json(req.body));
  app.use(errors);
  it("never leaks stacks or internal messages", async () => {
    for (const path of ["/boom", "/prisma"]) {
      const r = await request(app).post(path);
      expect(r.status).toBe(500);
      expect(r.body).toEqual({ error: "Unexpected server error" });
      expect(r.text).not.toMatch(/secret|db\.ts|db-host|stack/);
    }
  });
  it("keeps the app's own validation messages, and handles bad bodies", async () => {
    expect((await request(app).post("/mine")).body).toEqual({ error: "Exact amounts must equal the expense amount" });
    const big = await request(app).post("/echo").set("Content-Type", "application/json").send(JSON.stringify({ x: "y".repeat(5000) }));
    expect(big.status).toBe(413);
    expect(big.body).toEqual({ error: "Request body is too large" });
    const bad = await request(app).post("/echo").set("Content-Type", "application/json").send("{not json");
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: "Request body isn't valid JSON" });
  });
});

describe("demo rate limit key", () => {
  it("counts an IPv4 address as itself and a whole IPv6 /64 as one visitor", () => {
    expect(ipKey("203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("::ffff:203.0.113.7")).toBe("::ffff:203.0.113.7");
    expect(ipKey("2001:db8:1:2:aaaa::1")).toBe(ipKey("2001:0db8:0001:0002:bbbb:cccc:dddd:eeee"));
    expect(ipKey("2001:db8::1")).toBe(ipKey("2001:db8:0:0:ffff::9"));
    expect(ipKey("2001:db8:1:2::1")).not.toBe(ipKey("2001:db8:1:3::1"));
  });
});

describe("demo limits", () => {
  it("on Render, counts the visitor Cloudflare names, not Render's proxy; elsewhere ignores that header", () => {
    const req = { ip: "10.226.0.1", get: (h: string) => (h === "cf-connecting-ip" ? "203.0.113.9" : undefined) } as never;
    expect(visitorKey(req)).toBe("10.226.0.1");
    vi.stubEnv("RENDER", "true");
    expect(visitorKey(req)).toBe("203.0.113.9");
    vi.unstubAllEnvs();
  });
  it.each([
    ["login", () => createAuthLimiter(2), 2],
    ["demo writes", () => createDemoWriteLimiter(2), 2],
    ["demo reset", createDemoLimiter, 5],
    ["refused demo attempts", createRefusedDemoLimiter, 30],
  ])("the %s limiter counts each Cloudflare visitor separately on Render", async (_name, make, limit) => {
    vi.stubEnv("RENDER", "true");
    try {
      const app = express().post("/", make(), (_q, r) => { r.sendStatus(503); });
      const from = async (visitor: string) => (await request(app).post("/").set({ Authorization: "Bearer x", "cf-connecting-ip": visitor })).status;
      for (let i = 0; i < limit; i++) expect(await from("203.0.113.1")).toBe(503);
      expect(await from("203.0.113.1")).toBe(429);
      expect(await from("203.0.113.2")).toBe(503); // same proxy address, another visitor
    } finally { vi.unstubAllEnvs(); }
  });
  it("limits writes made with a demo token, not reads or cookie requests", async () => {
    const app = express().use(createDemoWriteLimiter(2)).use((_q, r) => { r.sendStatus(200); });
    const demo = { Authorization: "Bearer x" };
    for (let i = 0; i < 2; i++) expect((await request(app).post("/").set(demo)).status).toBe(200);
    expect((await request(app).post("/").set(demo)).status).toBe(429);
    expect((await request(app).get("/").set(demo)).status).toBe(200);
    expect((await request(app).post("/")).status).toBe(200);
  });
});
