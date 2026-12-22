/**
 * The public demo's limits, through the real route. The workspace builder and Prisma are stand-ins, so this needs no
 * database. Every test uses its own address, because the counters live as long as the router.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import http from "node:http";
import type { AddressInfo } from "node:net";

const { build, findUser } = vi.hoisted(() => {
  process.env.JWT_SECRET = "unit-test-secret";
  return { build: vi.fn(), findUser: vi.fn() };
});
vi.mock("../lib/prisma.js", () => ({ prisma: { user: { findUnique: findUser } } }));
vi.mock("../lib/demoWorkspace.js", () => ({ buildDemoWorkspace: build, deleteDemoUsers: vi.fn(), workspaceKeyOf: vi.fn(), workspaceUsers: vi.fn() }));

const { demoRouter } = await import("./demo.js");
const { errors, HttpError } = await import("../middleware/errors.js");
const { signToken } = await import("../lib/token.js");

const app = express();
app.set("trust proxy", 1);
app.use("/api/demo", demoRouter);
app.use(errors);

const HOUR = 3600e3;
const made = { galvinId: "u1", groupId: "g1", expiresAt: new Date(Date.now() + 24 * HOUR) };
const succeeds = () => build.mockResolvedValue(made);
const isFull = () => build.mockRejectedValue(new HttpError(503, "The demo is full right now."));
const start = (ip: string) => request(app).post("/api/demo").set("X-Forwarded-For", ip);
async function startMany(ip: string, n: number) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((await start(ip)).status);
  return out;
}
const times = (status: number, n: number) => Array<number>(n).fill(status);

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); build.mockReset(); });

describe("demo reset", () => {
  it("answers 'already reset' when another reset removed the account after sign-in was checked", async () => {
    findUser.mockResolvedValueOnce({ isDemo: true, demoExpiresAt: new Date(Date.now() + HOUR) }).mockResolvedValueOnce(null);
    const r = await request(app).post("/api/demo/reset").set("Authorization", `Bearer ${signToken("gone")}`).set("X-Forwarded-For", "203.0.113.40");
    expect([r.status, r.body.error]).toEqual([409, "This demo has already been reset. Reload the page."]);
    expect(build).not.toHaveBeenCalled();
  });
});

describe("cap on active demos (DEMO_MAX_ACTIVE)", () => {
  let n = 0;
  const capFor = async (value: string) => {
    succeeds();
    vi.stubEnv("DEMO_MAX_ACTIVE", value);
    expect((await start(`192.0.2.${++n}`)).status).toBe(201);
    return build.mock.calls[0][2].cap;
  };
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(["thirty", "-1", "2.5", "30x", "NaN", "Infinity", "1e9"])("uses 30 and logs a warning for the value %j", async bad => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await capFor(bad)).toBe(30);
    expect(warn.mock.calls.flat().join()).toMatch(/DEMO_MAX_ACTIVE.*30/);
  });

  it("takes whole numbers, including 0 (demo off), and treats empty as unset", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await capFor("12")).toBe(12);
    build.mockReset();
    expect(await capFor("0")).toBe(0);
    build.mockReset();
    expect(await capFor("")).toBe(30);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("public demo start limits", () => {
  it("allows 5 starts an hour by default", async () => {
    succeeds();
    expect(await startMany("203.0.113.1", 6)).toEqual([...times(201, 5), 429]);
  });

  it("allows 10 starts a day by default, however they are spread out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    succeeds();
    for (let i = 0; i < 10; i++) {
      expect((await start("203.0.113.2")).status).toBe(201);
      vi.setSystemTime(Date.now() + 2 * HOUR);
    }
    expect((await start("203.0.113.2")).status).toBe(429);
    vi.setSystemTime(Date.now() + 5 * HOUR); // more than 24 hours after the first one
    expect((await start("203.0.113.2")).status).toBe(201);
  });

  it("takes both limits from the environment", async () => {
    succeeds();
    vi.stubEnv("DEMO_STARTS_PER_HOUR", "7");
    expect(await startMany("203.0.113.3", 8)).toEqual([...times(201, 7), 429]);
    vi.stubEnv("DEMO_STARTS_PER_HOUR", "100");
    vi.stubEnv("DEMO_STARTS_PER_DAY", "2");
    expect(await startMany("203.0.113.4", 3)).toEqual([201, 201, 429]);
  });

  it.each(["", "0", "-1", "2.5", "5abc", "abc", "Infinity", " 7 "])("falls back to the defaults for the value %j", async bad => {
    succeeds();
    const n = ["", "0", "-1", "2.5", "5abc", "abc", "Infinity", " 7 "].indexOf(bad);
    vi.stubEnv("DEMO_STARTS_PER_HOUR", bad);
    expect(await startMany(`198.51.100.${n + 1}`, 6)).toEqual([...times(201, 5), 429]);
    vi.stubEnv("DEMO_STARTS_PER_HOUR", "100");
    vi.stubEnv("DEMO_STARTS_PER_DAY", bad);
    expect(await startMany(`198.51.100.${n + 101}`, 11)).toEqual([...times(201, 10), 429]);
  });

  it("counts only demos that started, not refused attempts", async () => {
    isFull();
    expect(await startMany("203.0.113.5", 12)).toEqual(times(503, 12));
    succeeds();
    expect(await startMany("203.0.113.5", 6)).toEqual([...times(201, 5), 429]);
  });

  it("stops an address that keeps being refused, after 30 tries in 15 minutes", async () => {
    isFull();
    expect(await startMany("203.0.113.6", 31)).toEqual([...times(503, 30), 429]);
    succeeds();
    expect((await start("203.0.113.6")).status).toBe(429);
    expect(build).toHaveBeenCalledTimes(30);
  });

  it("doesn't count demos that started as refused attempts", async () => {
    succeeds();
    vi.stubEnv("DEMO_STARTS_PER_HOUR", "100");
    vi.stubEnv("DEMO_STARTS_PER_DAY", "100");
    expect(await startMany("203.0.113.7", 40)).toEqual(times(201, 40));
  });

  it("still counts a demo when the visitor disconnects while it is being built", async () => {
    vi.stubEnv("DEMO_STARTS_PER_HOUR", "1");
    let finish!: () => void, building!: () => void;
    const reached = new Promise<void>(r => { building = r; });
    build.mockImplementationOnce(() => new Promise(r => { finish = () => r(made); building(); }));
    const server = app.listen(0);
    try {
      const req = http.request({ port: (server.address() as AddressInfo).port, method: "POST", path: "/api/demo", headers: { "X-Forwarded-For": "203.0.113.8" } });
      req.on("error", () => {});
      req.end();
      await reached;
      req.destroy();
      await new Promise(r => setTimeout(r, 50));
      finish();
      await new Promise(r => setTimeout(r, 50));
    } finally { server.close(); }
    succeeds();
    expect((await start("203.0.113.8")).status).toBe(429);
  });

  it("on Render, one visitor's demo being built doesn't hold up another behind the same proxy", async () => {
    vi.stubEnv("RENDER", "true");
    let finish!: () => void;
    const held = new Promise<typeof made>(r => { finish = () => r(made); });
    build.mockReturnValue(held);
    const both = Promise.all(["203.0.113.30", "203.0.113.31"].map(async v => (await start("10.0.0.2").set("cf-connecting-ip", v)).status));
    await new Promise(r => setTimeout(r, 100));
    finish();
    expect(await both).toEqual([201, 201]);
  });

  it("on Render, gives each Cloudflare visitor their own allowance, though the proxy address is the same", async () => {
    vi.stubEnv("RENDER", "true");
    succeeds();
    const from = async (visitor: string) => (await start("10.0.0.1").set("cf-connecting-ip", visitor)).status;
    for (let i = 0; i < 5; i++) expect(await from("203.0.113.20")).toBe(201);
    expect(await from("203.0.113.20")).toBe(429);
    expect(await from("203.0.113.21")).toBe(201);
  });
});
