import { describe, expect, it, vi } from "vitest";
import type { Summary } from "./summary.js";
import { CACHE_MS, RefreshLimitError, chatProvider, createInsights, parseTips, providerFromEnv, ruleTips, type Provider } from "./tips.js";

const summary = (over: Partial<Summary> = {}): Summary => ({
  month: "2026-10", dayOfMonth: 20, daysInMonth: 31,
  totals: { thisMonthCents: 900000, avgLast3Cents: 800000 },
  categories: [{ category: "Food", thisMonthCents: 600000, avgLast3Cents: 400000 }, { category: "Rent", thisMonthCents: 300000, avgLast3Cents: 400000 }],
  budgets: [], recurring: [], balances: { owedToMeCents: 0, iOweCents: 0, groups: 1 }, ...over,
});

describe("rule-based tips", () => {
  it("flags a category above its usual pace, with real numbers", () => {
    const tips = ruleTips(summary());
    expect(tips).toHaveLength(3);
    // ₹6,000 by day 20 of 31 → ₹9,300 pace vs ₹4,000 usual = +133%
    expect(tips[0]).toBe("Food is 133% above your usual pace: ₹6,000.00 so far against ₹4,000.00 in a typical month. Worth a look before month end.");
  });
  it("puts budgets first, then the biggest overspend or what you owe", () => {
    const tips = ruleTips(summary({
      budgets: [{ category: "Food", limitCents: 500000, spentCents: 600000 }, { category: "Entertainment", limitCents: 100000, spentCents: 85000 }],
      balances: { owedToMeCents: 45000, iOweCents: 120000, groups: 2 },
    }));
    expect(tips[0]).toBe("You're ₹1,000.00 over your Food budget this month. Pausing extra food spends for the next 12 days keeps it from growing.");
    expect(tips[1]).toBe("You've used 85% of your Entertainment budget with 12 days to go. About ₹12.50 a day keeps you inside it.");
    expect(tips[2]).toMatch(/^Food is 133% above your usual pace/); // a big spike outranks owing money (73 vs 70)
    const noSpike = ruleTips(summary({ categories: [], balances: { owedToMeCents: 45000, iOweCents: 120000, groups: 2 } }));
    expect(noSpike[0]).toBe("You owe ₹1,200.00 across your groups. Clearing it from Settle up (UPI takes a minute) keeps the room happy.");
    expect(noSpike[1]).toBe("Friends owe you ₹450.00. A friendly Remind on Settle up usually does it.");
  });
  it("always gives 3 tips, even for a brand-new account", () => {
    const tips = ruleTips(summary({ categories: [], totals: { thisMonthCents: 0, avgLast3Cents: 0 }, balances: { owedToMeCents: 0, iOweCents: 0, groups: 0 } }));
    expect(tips).toHaveLength(3);
    expect(tips[0]).toMatch(/budget for Food/);
  });
  it("doesn't call early-month spending a trend before day 7", () => {
    const tips = ruleTips(summary({ dayOfMonth: 3, categories: [{ category: "Food", thisMonthCents: 100000, avgLast3Cents: 400000 }] }));
    expect(tips.join(" ")).not.toMatch(/above your usual/);
  });
});

describe("AI provider", () => {
  it("is off unless AI_PROVIDER and AI_API_KEY are both set", () => {
    expect(providerFromEnv({})).toBeNull();
    expect(providerFromEnv({ AI_PROVIDER: "groq" })).toBeNull();
    expect(providerFromEnv({ AI_API_KEY: "k" })).toBeNull();
    expect(providerFromEnv({ AI_PROVIDER: "none", AI_API_KEY: "k" })).toBeNull();
    expect(providerFromEnv({ AI_PROVIDER: "something-else", AI_API_KEY: "k" })).toBeNull(); // no preset, no AI_BASE_URL
    expect(providerFromEnv({ AI_PROVIDER: "groq", AI_API_KEY: "k" })?.name).toBe("groq · llama-3.1-8b-instant");
    expect(providerFromEnv({ AI_PROVIDER: "gemini", AI_API_KEY: "k", AI_MODEL: "gemini-x" })?.name).toBe("gemini · gemini-x");
  });
  it("sends only the summary and parses exactly 3 tips", async () => {
    const fetch = vi.fn(async (_url: string, init: any) => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Sure!\n["One ₹1", "Two", "Three", "Four"]' } }] }) }));
    const p = chatProvider({ name: "groq", baseUrl: "https://example.test/v1/", apiKey: "secret", model: "m", fetch: fetch as any });
    const s = summary();
    expect(await p.tips(s)).toEqual(["One ₹1", "Two", "Three"]);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://example.test/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer secret");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("m");
    expect(JSON.parse(body.messages[1].content)).toEqual(s);
  });
  it("rejects replies that aren't 3 usable tips", () => {
    for (const bad of ["no json here", '["only", "two"]', '[1, 2, 3]', '["", "b", "c"]', `["${"x".repeat(301)}", "b", "c"]`]) expect(() => parseTips(bad)).toThrow();
  });
});

describe("insights service (fake provider, fake clock)", () => {
  const setup = (provider: Provider | null) => {
    let t = Date.UTC(2026, 9, 29, 9);
    const summarize = vi.fn(async () => summary());
    const svc = createInsights({ summarize, provider: () => provider, now: () => t, log: () => {} });
    return { svc, summarize, advance: (ms: number) => { t += ms; } };
  };
  it("uses the provider when there is one", async () => {
    const { svc } = setup({ name: "fake", tips: async () => ["a", "b", "c"] });
    expect(await svc.get("u1")).toMatchObject({ tips: ["a", "b", "c"], source: "ai", label: "AI tips (fake)", refreshesLeft: 5 });
  });
  it("falls back to the rules, labelled, with no provider or when it fails", async () => {
    const none = await setup(null).svc.get("u1");
    expect(none).toMatchObject({ source: "rules", label: "Based on your numbers" });
    expect(none.tips).toEqual(ruleTips(summary()));
    const failing = await setup({ name: "fake", tips: async () => { throw new Error("503"); } }).svc.get("u1");
    expect(failing).toMatchObject({ source: "rules", label: "Based on your numbers", tips: ruleTips(summary()) });
  });
  it("caches each user's tips for 6 hours", async () => {
    const provider = { name: "fake", tips: vi.fn(async () => ["a", "b", "c"]) };
    const { svc, summarize, advance } = setup(provider);
    await svc.get("u1"); await svc.get("u1");
    advance(CACHE_MS - 1000); await svc.get("u1");
    expect(provider.tips).toHaveBeenCalledTimes(1);
    await svc.get("u2"); // another user has their own
    expect(provider.tips).toHaveBeenCalledTimes(2);
    advance(2000); await svc.get("u1");
    expect(provider.tips).toHaveBeenCalledTimes(3);
    expect(summarize).toHaveBeenCalledTimes(3);
  });
  it("allows 5 refreshes per user per rolling day", async () => {
    const provider = { name: "fake", tips: vi.fn(async () => ["a", "b", "c"]) };
    const { svc, advance } = setup(provider);
    for (let i = 4; i >= 0; i--) { expect((await svc.refresh("u1")).refreshesLeft).toBe(i); advance(60_000); }
    await expect(svc.refresh("u1")).rejects.toBeInstanceOf(RefreshLimitError);
    expect(provider.tips).toHaveBeenCalledTimes(5);
    expect((await svc.refresh("u2")).refreshesLeft).toBe(4); // per user
    expect((await svc.get("u1")).refreshesLeft).toBe(0); // reading the cache is still fine
    advance(24 * 60 * 60 * 1000 - 4 * 60_000 - 1_000); // just under a day after the 2nd refresh: only the 1st has dropped out
    expect((await svc.refresh("u1")).refreshesLeft).toBe(0);
    await expect(svc.refresh("u1")).rejects.toBeInstanceOf(RefreshLimitError);
  });
});
