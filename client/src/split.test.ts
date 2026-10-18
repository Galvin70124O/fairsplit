// Runs under the server's Vitest (see server/vitest.config.ts); excluded from the client tsc build.
import { describe, it, expect } from "vitest";
import { calculateSplit, toCents } from "../../server/src/lib/money.js";
import { editValues, evenValues, participantValues, previewSplit, SplitMethod, splitPaise, toPaise } from "./split";

/** What the server saves for this form input (mirrors POST /expenses), or null if it rejects it. */
function serverShares(amount: string, method: SplitMethod, raw: string[]): number[] | null {
  const values = participantValues(method, raw).map(v => (method === "EXACT" ? toCents(v || 0) : v));
  try {
    return calculateSplit(toCents(amount), method, values);
  } catch {
    return null;
  }
}

/** Client preview and server must agree on both validity and every paisa. */
function expectAgree(amount: string, method: SplitMethod, raw: string[]) {
  const preview = previewSplit(toPaise(amount), method, raw);
  const server = serverShares(amount, method, raw);
  const ctx = JSON.stringify({ amount, method, raw, preview, server });
  expect(preview.error === null, ctx).toBe(server !== null);
  if (server) {
    expect(preview.shares, ctx).toEqual(server);
    expect(server.reduce((a, b) => a + b, 0), ctx).toBe(toCents(amount));
  }
}

describe("split.ts mirrors server money.ts", () => {
  it("splitPaise matches splitCents", () => {
    expect(splitPaise(1001, [1, 1, 1])).toEqual([334, 334, 333]);
    expect(splitPaise(1000, [4, 3, 2, 1])).toEqual(calculateSplit(1000, "SHARES", [4, 3, 2, 1]));
  });

  it("equal split puts the remainder on the first people", () => {
    expect(previewSplit(1001, "EQUAL", ["", "", ""]).shares).toEqual([334, 334, 333]);
    expectAgree("10.01", "EQUAL", ["", "", ""]);
    expectAgree("0.01", "EQUAL", ["", "", ""]);
  });

  it("exact values are rupees converted to paise", () => {
    expectAgree("100", "EXACT", ["40", "60"]);
    expectAgree("100", "EXACT", ["40", "59.99"]); // short by 1 paisa: both reject
    expectAgree("0.30", "EXACT", ["0.1", "0.2"]); // float-prone input
    expectAgree("100", "EXACT", ["100", ""]);
    expect(previewSplit(10000, "EXACT", ["40", "60"]).shares).toEqual([4000, 6000]);
  });

  it("percentages compare in hundredths", () => {
    expectAgree("300", "PERCENTAGE", ["33.33", "33.33", "33.34"]);
    expectAgree("10", "PERCENTAGE", ["50", "49.99"]);
    expectAgree("10", "PERCENTAGE", ["50", "50.01"]);
    expectAgree("1200", "PERCENTAGE", ["40", "30", "20", "10"]);
    expectAgree("0.05", "PERCENTAGE", ["33.33", "33.33", "33.34"]);
  });

  it("shares, including zero weights and all-zero", () => {
    expectAgree("10", "SHARES", ["4", "3", "2", "1"]);
    expectAgree("10", "SHARES", ["2", "0", "1"]);
    expectAgree("10", "SHARES", ["1.5", "1"]);
    expectAgree("10", "SHARES", ["0", ""]);
  });

  it("negative values are rejected by both", () => {
    expectAgree("10", "SHARES", ["-1", "2"]);
    expectAgree("10", "EXACT", ["-5", "15"]);
  });

  it("'Split evenly' values are always accepted", () => {
    for (const method of ["EXACT", "PERCENTAGE", "SHARES"] as SplitMethod[])
      for (let n = 1; n <= 7; n++)
        for (const amount of ["0.01", "1", "10.01", "999.99", "1234.56"])
          expectAgree(amount, method, evenValues(toPaise(amount), method, n));
  });

  it("agrees on randomised input across all modes", () => {
    let seed = 214; // deterministic PRNG (mulberry32)
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
    /** Random non-negative integers of length n summing to total. */
    const parts = (total: number, n: number) => {
      const cuts = Array.from({ length: n - 1 }, () => int(0, total)).sort((a, b) => a - b);
      return [...cuts, total].map((c, i) => c - (i ? cuts[i - 1] : 0));
    };
    const nudge = (xs: number[]) => (rand() < 0.2 ? xs.map((x, i) => (i === 0 ? x + 1 : x)) : xs);

    for (let k = 0; k < 3000; k++) {
      const paise = int(1, 2_000_000);
      const amount = (paise / 100).toFixed(2);
      const n = int(1, 6);
      const method = (["EQUAL", "EXACT", "PERCENTAGE", "SHARES"] as SplitMethod[])[k % 4];
      let raw: string[];
      if (method === "EQUAL") raw = Array(n).fill("");
      else if (method === "EXACT") raw = nudge(parts(paise, n)).map(p => String(p / 100));
      else if (method === "PERCENTAGE") raw = nudge(parts(10000, n)).map(h => String(h / 100));
      else raw = Array.from({ length: n }, () => (rand() < 0.2 ? String(int(1, 9) / 2) : String(int(0, 5))));
      expectAgree(amount, method, raw);
    }
  });
});

describe("editValues rebuilds a saved expense's inputs", () => {
  /** Saves like POST /expenses (shares + stored value), then checks the prefilled form re-saves identically. */
  function roundTrip(amount: string, method: SplitMethod, raw: string[]) {
    const values = participantValues(method, raw).map(v => (method === "EXACT" ? toCents(v || 0) : v));
    const shares = calculateSplit(toCents(amount), method, values);
    const stored = values.map(v => (method === "PERCENTAGE" || method === "SHARES" ? Math.round(v * 100) : v));
    const prefill = editValues(method, shares.map((shareCents, i) => ({ shareCents, value: stored[i] })));
    const again = previewSplit(toPaise(amount), method, method === "EQUAL" ? raw : prefill);
    expect(again.error, JSON.stringify({ prefill })).toBeNull();
    expect(again.shares).toEqual(shares);
    return prefill;
  }
  it("restores what was typed in each mode", () => {
    expect(roundTrip("300", "PERCENTAGE", ["33.33", "33.33", "33.34"])).toEqual(["33.33", "33.33", "33.34"]);
    expect(roundTrip("100", "EXACT", ["40", "59.99", "0.01"])).toEqual(["40.00", "59.99", "0.01"]);
    expect(roundTrip("10", "SHARES", ["2", "1.5", "1"])).toEqual(["2", "1.5", "1"]);
    roundTrip("10.01", "EQUAL", ["", "", ""]);
  });
  it("handles old rows: raw integer percentages and truncated decimals", () => {
    expect(editValues("PERCENTAGE", [{ shareCents: 48000, value: 40 }, { shareCents: 36000, value: 30 }, { shareCents: 36000, value: 30 }]))
      .toEqual(["40", "30", "30"]);
    const legacy = editValues("PERCENTAGE", [1000, 1000, 1000].map(shareCents => ({ shareCents, value: 33 })));
    expect(previewSplit(3000, "PERCENTAGE", legacy).error).toBeNull();
    expect(previewSplit(3000, "PERCENTAGE", legacy).shares).toEqual([1000, 1000, 1000]);
  });
});
