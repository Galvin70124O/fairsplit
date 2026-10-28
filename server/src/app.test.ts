import { describe, it, expect, vi } from "vitest";
import request from "supertest";

// Every Prisma model method becomes a spy, so the test fails if the health route touches the database.
const calls: string[] = [];
vi.mock("./lib/prisma.js", () => {
  const model = (name: string) => new Proxy({}, { get: (_t, op) => (...args: unknown[]) => { calls.push(`${name}.${String(op)}`); return Promise.resolve(null); } });
  return { prisma: new Proxy({}, { get: (_t, name) => model(String(name)) }) };
});

describe("GET /api/health", () => {
  it("answers 200 {ok:true} when signed out, without any Prisma call", async () => {
    const { app } = await import("./app.js");
    const r = await request(app).get("/api/health");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(calls).toEqual([]);
  });
});
