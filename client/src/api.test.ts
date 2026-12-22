// Run by the server Vitest (server/vitest.config.ts), like split.test.ts; fetch is faked, nothing leaves the process.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, expenseSaved, newPageView, onExpenseSaved, startDemo, demoFromHash } from "./api";

type Call = { path: string; method: string; resolve: (body: unknown) => void };
let calls: Call[] = [];
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
beforeEach(() => {
  calls = [];
  newPageView();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    new Promise(resolve => calls.push({ path: url.replace(/^\/api/, ""), method: init.method ?? "GET", resolve: b => resolve(json(b)) })));
});
const tick = () => new Promise(r => setTimeout(r, 0));

describe("api(): totals after a saved expense", () => {
  it("asks again for a GET that was still waiting when a write finished", async () => {
    const overview = api("/dashboard");
    const save = api("/expenses", { method: "POST", body: "{}" });
    await tick();
    calls[1].resolve({ id: "e1" });
    await save;
    calls[0].resolve({ myShareCents: 0 }); // answered before the save landed
    await tick();
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(["GET /dashboard", "POST /expenses", "GET /dashboard"]);
    calls[2].resolve({ myShareCents: 100 });
    expect(await overview).toEqual({ myShareCents: 100 });
  });

  it("doesn't repeat a GET when no write finished meanwhile, and a write clears shared GETs", async () => {
    const a = api("/dashboard");
    expect(api("/dashboard")).toBe(a);
    await tick();
    calls[0].resolve({ myShareCents: 0 });
    expect(await a).toEqual({ myShareCents: 0 });
    expect(calls).toHaveLength(1);
    const save = api("/expenses", { method: "POST", body: "{}" });
    await tick();
    calls[1].resolve({});
    await save;
    expect(api("/dashboard")).not.toBe(a);
  });

  it("tells every subscribed page when an expense is saved, until it unsubscribes", () => {
    const overview = vi.fn(), group = vi.fn();
    const stop = onExpenseSaved(overview);
    onExpenseSaved(group);
    expenseSaved();
    expect(overview).toHaveBeenCalledTimes(1);
    expect(group).toHaveBeenCalledTimes(1);
    stop();
    expenseSaved();
    expect(overview).toHaveBeenCalledTimes(1);
    expect(group).toHaveBeenCalledTimes(2);
  });
});

describe("startDemo()", () => {
  it("sends one request however many times it's clicked while it is running", async () => {
    const first = startDemo(), second = startDemo();
    await tick();
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(["POST /demo"]);
    calls[0].resolve({ token: "t", groupId: "g" });
    expect(await first).toEqual(await second);
    startDemo(); // once it has finished, a new click asks again
    await tick();
    expect(calls).toHaveLength(2);
  });
});

describe("demoFromHash()", () => {
  const mine = "https://app.test", opener = (origin: string) => ({ location: { origin } });
  it("accepts a demo link only in a tab this site opened", () => {
    expect(demoFromHash("#demo=abc", opener(mine), mine)).toBe("abc");
    expect(demoFromHash("#demo=abc", null, mine)).toBeNull();
    expect(demoFromHash("#demo=abc", opener("https://evil.test"), mine)).toBeNull();
    expect(demoFromHash("#demo=abc", { get location(): never { throw new Error("cross-origin"); } }, mine)).toBeNull();
    expect(demoFromHash("#other", opener(mine), mine)).toBeNull();
  });
});
