import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { createAuthLimiter } from "./security.js";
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
