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

describe("demo write limit", () => {
  it("is applied by the app itself to writes made with a demo token", async () => {
    vi.stubEnv("DEMO_WRITE_LIMIT", "2");
    vi.resetModules(); // the app reads the limit when it is loaded
    try {
      const { app } = await import("./app.js");
      const write = async () => (await request(app).post("/api/demo/reset").set("Authorization", "Bearer not-a-token")).status;
      expect([await write(), await write(), await write()]).toEqual([401, 401, 429]);
    } finally { vi.unstubAllEnvs(); vi.resetModules(); }
  });
});

describe("service-worker kill switch (SW_DISABLED=1)", () => {
  it("serves the real worker and {serviceWorker:true} normally, and the kill worker when switched on", async () => {
    const { app } = await import("./app.js");
    const { KILL_WORKER } = await import("./lib/pwa.js");
    const saved = process.env.SW_DISABLED;
    try {
      delete process.env.SW_DISABLED;
      const on = await request(app).get("/api/pwa");
      expect(on.body).toEqual({ serviceWorker: true });
      expect(on.headers["cache-control"]).toBe("no-store");
      // The real worker comes from client/dist when it has been built (404 otherwise, e.g. in CI before the build).
      expect((await request(app).get("/sw.js")).text).not.toBe(KILL_WORKER);

      process.env.SW_DISABLED = "1"; // read per request, no restart needed
      expect((await request(app).get("/api/pwa")).body).toEqual({ serviceWorker: false });
      const sw = await request(app).get("/sw.js");
      expect(sw.status).toBe(200);
      expect(sw.headers["content-type"]).toMatch(/javascript/);
      expect(sw.headers["cache-control"]).toBe("no-cache");
      expect(sw.text).toBe(KILL_WORKER);
      expect(sw.text).toMatch(/skipWaiting/);
      expect(sw.text).toMatch(/caches\.delete/);
      expect(sw.text).toMatch(/registration\.unregister/);
      expect(sw.text).not.toMatch(/addEventListener\("fetch"/); // nothing intercepted while it winds down
      expect(calls).toEqual([]);
    } finally {
      if (saved === undefined) delete process.env.SW_DISABLED; else process.env.SW_DISABLED = saved;
    }
  });
});
