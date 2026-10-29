import { formatRupees } from "../money.js";
import type { Summary } from "./summary.js";

/**
 * Insights: 3 short tips from the user's own Summary. An AI provider writes them when one is configured
 * (AI_PROVIDER + AI_API_KEY); otherwise, or when the call fails, rule-based tips labelled "Based on your numbers".
 * Each user's tips are cached for 6 hours, and "Refresh" is limited to 5 a day.
 */
export type Insights = { tips: string[]; source: "ai" | "rules"; label: string; generatedAt: string; refreshesLeft: number };

// ---------- Rule-based tips (always available, no key needed) ----------

const pct = (a: number, b: number) => Math.round(((a - b) / b) * 100);
/** Whole rupees read better in advice: ₹220, ₹1,250. */
const rupees = (paise: number) => formatRupees(Math.round(paise / 100) * 100).replace(/\.00$/, "");
const MIN = 20000; // ₹200: ignore categories too small to matter

/** Up to 3 practical tips from the numbers, most useful first. Always returns exactly 3. */
export function ruleTips(s: Summary): string[] {
  const left = s.daysInMonth - s.dayOfMonth + 1;
  // A month's pace is only meaningful after the first week; before that, compare what's already spent.
  const projected = (c: number) => (s.dayOfMonth >= 7 ? Math.round((c * s.daysInMonth) / s.dayOfMonth) : c);
  const scored: [number, string][] = [];

  for (const b of s.budgets) {
    const used = b.limitCents ? b.spentCents / b.limitCents : 0;
    if (used >= 1) scored.push([100 + used, `You're ${rupees(b.spentCents - b.limitCents)} over your ${b.category} budget this month. Pausing extra ${b.category.toLowerCase()} spends for the next ${left} day${left === 1 ? "" : "s"} keeps it from growing.`]);
    else if (used >= 0.8) scored.push([90 + used, `You've used ${Math.round(used * 100)}% of your ${b.category} budget with ${left} day${left === 1 ? "" : "s"} to go. About ${rupees(Math.floor((b.limitCents - b.spentCents) / left))} a day keeps you inside it.`]);
  }
  for (const c of s.categories) {
    if (c.avgLast3Cents < MIN) continue;
    const p = pct(projected(c.thisMonthCents), c.avgLast3Cents);
    if (p >= 25) scored.push([60 + Math.min(p, 200) / 10, `${c.category} is ${p}% above your usual${s.dayOfMonth >= 7 ? " pace" : ""}: ${rupees(c.thisMonthCents)} so far against ${rupees(c.avgLast3Cents)} in a typical month. Worth a look before month end.`]);
    else if (p <= -25 && s.dayOfMonth >= 15) scored.push([30, `${c.category} is ${-p}% below your usual this month. Nice: that's about ${rupees(c.avgLast3Cents - projected(c.thisMonthCents))} you could put aside.`]);
  }
  if (s.balances.iOweCents > 0) scored.push([70, `You owe ${rupees(s.balances.iOweCents)} across your groups. Clearing it from Settle up (UPI takes a minute) keeps the room happy.`]);
  if (s.balances.owedToMeCents > 0) scored.push([65, `Friends owe you ${rupees(s.balances.owedToMeCents)}. A friendly Remind on Settle up usually does it.`]);
  const fixed = s.recurring.reduce((a, r) => a + r.myShareCents, 0);
  if (fixed > 0 && s.totals.avgLast3Cents > 0) scored.push([40, `Fixed monthly bills (${[...new Set(s.recurring.map(r => r.category.toLowerCase()))].join(", ")}) come to ${rupees(fixed)}, about ${Math.round((fixed / s.totals.avgLast3Cents) * 100)}% of a usual month. Everything else is where you can save.`]);
  if (!s.budgets.length) {
    const top = s.categories.find(c => c.avgLast3Cents >= MIN);
    scored.push([35, top ? `Set a monthly ${top.category} budget of about ${rupees(Math.ceil(top.avgLast3Cents / 10000) * 10000)} (your usual) and FairSplit will warn you at 80%.` : "Set a monthly budget for Food on the Budgets page and FairSplit will warn you at 80%."]);
  }
  const fallback = [
    "Log small spends like chai and snacks too: they add up faster than the big bills.",
    "Split shared groceries the day you buy them, so nobody has to remember later.",
    "Add your UPI ID on the Profile page so friends can pay you back in one tap.",
  ];
  const tips = scored.sort((a, b) => b[0] - a[0]).map(([, t]) => t);
  for (const f of fallback) if (tips.length < 3) tips.push(f);
  return tips.slice(0, 3);
}

// ---------- AI providers (pluggable, off unless configured) ----------

export type Provider = { name: string; tips: (s: Summary) => Promise<string[]> };

/**
 * One implementation covers the OpenAI-style chat API that Groq, Google Gemini, OpenRouter, Mistral and OpenAI all
 * offer. AI_PROVIDER picks the endpoint (or AI_BASE_URL sets any compatible one), AI_MODEL the model.
 */
export const PRESETS: Record<string, { baseUrl: string; model: string }> = {
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.1-8b-instant" },
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash-lite" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free" },
  mistral: { baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
};

const SYSTEM = "You give money tips to an Indian college student who shares a hostel room and splits bills with friends. " +
  "You get a JSON summary of their own spending in paise (100 paise = ₹1). Reply with ONLY a JSON array of exactly 3 strings: " +
  "short, practical, friendly tips in plain English, each under 200 characters, amounts in ₹ like ₹1,250. " +
  "Use only the numbers given; don't invent people, places or amounts.";

/** Parses the model's reply into exactly 3 tips, or throws (the caller then falls back to the rules). */
export function parseTips(reply: string): string[] {
  const json = reply.slice(reply.indexOf("["), reply.lastIndexOf("]") + 1);
  const tips = JSON.parse(json);
  if (!Array.isArray(tips) || tips.length < 3 || !tips.slice(0, 3).every(t => typeof t === "string" && t.trim().length > 0 && t.length <= 300))
    throw new Error("Unexpected reply");
  return tips.slice(0, 3).map((t: string) => t.trim());
}

export function chatProvider(opts: { name: string; baseUrl: string; apiKey: string; model: string; fetch?: typeof fetch; timeoutMs?: number }): Provider {
  const doFetch = opts.fetch ?? fetch;
  return {
    name: `${opts.name} · ${opts.model}`,
    async tips(s) {
      const r = await doFetch(`${opts.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify({ model: opts.model, temperature: 0.4, max_tokens: 400, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: JSON.stringify(s) }] }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      });
      if (!r.ok) throw new Error(`AI provider answered ${r.status}`);
      const body: any = await r.json();
      return parseTips(String(body?.choices?.[0]?.message?.content ?? ""));
    },
  };
}

/** The configured provider, or null (the default): needs AI_PROVIDER and AI_API_KEY. */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): Provider | null {
  const name = (env.AI_PROVIDER ?? "").trim().toLowerCase(), apiKey = (env.AI_API_KEY ?? "").trim();
  if (!name || name === "none" || !apiKey) return null;
  const preset = PRESETS[name];
  const baseUrl = env.AI_BASE_URL?.trim() || preset?.baseUrl;
  const model = env.AI_MODEL?.trim() || preset?.model;
  if (!baseUrl || !model) return null; // unknown provider without AI_BASE_URL/AI_MODEL: stay on the rules
  return chatProvider({ name, baseUrl, apiKey, model });
}

// ---------- Cache and refresh limit ----------

export const CACHE_MS = 6 * 60 * 60 * 1000;
export const REFRESHES_PER_DAY = 5;
const DAY = 24 * 60 * 60 * 1000;
export class RefreshLimitError extends Error {}

/**
 * Per-user cache (6 h) and refresh limit (5 per rolling 24 h), in memory: FairSplit runs as one Render instance. A
 * restart empties both, which at worst means one extra set of tips per user.
 */
export function createInsights(deps: { summarize: (userId: string) => Promise<Summary>; provider: () => Provider | null; now?: () => number; log?: (msg: string) => void }) {
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { at: number; value: Omit<Insights, "refreshesLeft"> }>();
  const refreshes = new Map<string, number[]>();
  const recent = (userId: string) => (refreshes.get(userId) ?? []).filter(t => now() - t < DAY);

  async function generate(userId: string) {
    const summary = await deps.summarize(userId), provider = deps.provider();
    let value: Omit<Insights, "refreshesLeft"> | undefined;
    if (provider) {
      try { value = { tips: await provider.tips(summary), source: "ai", label: `AI tips (${provider.name})`, generatedAt: new Date(now()).toISOString() }; }
      catch (e: any) { deps.log?.(`Insights: AI provider failed, using rule-based tips (${e?.message ?? e})`); }
    }
    value ??= { tips: ruleTips(summary), source: "rules", label: "Based on your numbers", generatedAt: new Date(now()).toISOString() };
    cache.set(userId, { at: now(), value });
    return value;
  }
  const withLeft = (userId: string, value: Omit<Insights, "refreshesLeft">): Insights => ({ ...value, refreshesLeft: Math.max(0, REFRESHES_PER_DAY - recent(userId).length) });

  return {
    /** Cached tips if they're under 6 hours old, else fresh ones (that doesn't use up a refresh). */
    async get(userId: string) {
      const hit = cache.get(userId);
      return withLeft(userId, hit && now() - hit.at < CACHE_MS ? hit.value : await generate(userId));
    },
    /** New tips now; throws RefreshLimitError after 5 in 24 hours. */
    async refresh(userId: string) {
      const used = recent(userId);
      if (used.length >= REFRESHES_PER_DAY) throw new RefreshLimitError(`You can refresh tips ${REFRESHES_PER_DAY} times a day. Try again tomorrow.`);
      refreshes.set(userId, [...used, now()]);
      return withLeft(userId, await generate(userId));
    },
  };
}
