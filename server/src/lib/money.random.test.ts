import { describe, it, expect } from "vitest";
import { settlementPlan } from "./money.js";

const CASES = 1500;
const BRUTE_FORCE_PEOPLE = 7; // brute force gets slow quickly above this
type Net = Record<string, number>;

/** Seeded random numbers (mulberry32), so a failing case number always reproduces the same group. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (rand: () => number, lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

/** `n` whole-paise balances that total zero. Small steps make groups that cancel out common; step 1 gives odd paise. */
function zeroSum(rand: () => number, n: number): number[] {
  const [range, step] = rand() < 0.7 ? [5, 100] : [500000, 1];
  const values = Array.from({ length: n - 1 }, () => between(rand, -range, range) * step);
  return [...values, -values.reduce((a, b) => a + b, 0)];
}
/** A group of 2-10 people; half of them are two separate zero-sum circles joined together. */
function randomGroup(rand: () => number): Net {
  const n = between(rand, 2, 10);
  const first = n >= 4 && rand() < 0.5 ? between(rand, 2, n - 2) : n;
  const values = [...zeroSum(rand, first), ...(first < n ? zeroSum(rand, n - first) : [])];
  return shuffled(rand, Object.fromEntries(values.map((v, i) => [`u${i}`, v])));
}
function shuffled(rand: () => number, net: Net): Net {
  return Object.fromEntries(Object.entries(net).map(e => [rand(), e] as const).sort((a, b) => a[0] - b[0]).map(([, e]) => e));
}
/**
 * Fewest payments by trying them: the first person who isn't square settles completely with each person on the other
 * side in turn. It knows nothing about zero-sum groups, so it checks the idea behind settlementPlan, not only the code.
 */
function bruteForceMinimum(balances: number[]): number {
  const [first, ...rest] = balances.filter(v => v !== 0);
  if (first === undefined) return 0;
  let fewest = Infinity;
  rest.forEach((v, i) => {
    if (Math.sign(v) !== Math.sign(first)) fewest = Math.min(fewest, 1 + bruteForceMinimum(rest.map((x, k) => (k === i ? x + first : x))));
  });
  return fewest;
}
const groups = Array.from({ length: CASES }, (_, seed) => {
  const rand = rng(seed), net = randomGroup(rand);
  return { rand, net, label: `case ${seed}: ${JSON.stringify(net)}`, plan: settlementPlan(net) };
});

describe(`settlementPlan on ${CASES} seeded random groups of 2-10 people`, () => {
  it("leaves every balance at zero", () => {
    for (const { net, plan, label } of groups) {
      const after = { ...net };
      for (const t of plan.transfers) { after[t.from] += t.amountCents; after[t.to] -= t.amountCents; }
      expect(Object.values(after).every(v => v === 0), label).toBe(true);
    }
  });
  it("only suggests whole, positive payments between two different people", () => {
    for (const { plan, label } of groups)
      expect(plan.transfers.every(t => Number.isInteger(t.amountCents) && t.amountCents > 0 && t.from !== t.to), label).toBe(true);
  });
  it("gives the same payments whatever order the balances arrive in", () => {
    for (const { rand, net, plan, label } of groups) expect(settlementPlan(shuffled(rand, net)), label).toEqual(plan);
  });
  it(`matches the brute-force minimum for groups of up to ${BRUTE_FORCE_PEOPLE}`, () => {
    let cancelling = 0;
    for (const { net, plan, label } of groups) {
      const open = Object.values(net).filter(v => v !== 0);
      if (open.length > BRUTE_FORCE_PEOPLE) continue;
      expect(plan.exact, label).toBe(true);
      expect(plan.transfers.length, label).toBe(bruteForceMinimum(open));
      if (open.length > 3 && plan.transfers.length < open.length - 1) cancelling++;
    }
    expect(cancelling).toBeGreaterThan(200); // enough groups where smaller circles really do cancel out
  });
});
