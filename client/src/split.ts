/**
 * Client-side mirror of server/src/lib/money.ts so the form can preview
 * each person's share before saving. The server is still the source of truth.
 * All amounts are integer paise.
 */
export type SplitMethod = "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";

export const toPaise = (rupees: number | string) => Math.round(Number(rupees) * 100);

/** Largest-remainder split: shares always add up to exactly `total`. */
export function splitPaise(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || sum <= 0) return weights.map(() => 0);
  const raw = weights.map(w => (total * w) / sum);
  const base = raw.map(Math.floor);
  let remaining = total - base.reduce((a, b) => a + b, 0);
  raw
    .map((v, i) => ({ i, frac: v - base[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
    .forEach(x => { if (remaining-- > 0) base[x.i]++; });
  return base;
}

export type SplitPreview = {
  shares: number[];        // paise per participant
  error: string | null;    // why the split can't be saved yet
  summary: string;         // e.g. "85% assigned · 15% left"
};

const fmt = (p: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(p / 100);

export function previewSplit(totalPaise: number, method: SplitMethod, rawValues: string[]): SplitPreview {
  const n = rawValues.length;
  if (!n) return { shares: [], error: "Pick at least one person to split with.", summary: "" };
  const nums = rawValues.map(v => (v === "" ? 0 : Number(v)));
  if (nums.some(v => !Number.isFinite(v) || v < 0)) {
    return { shares: rawValues.map(() => 0), error: "Values can't be negative.", summary: "" };
  }

  if (method === "EQUAL") {
    const shares = splitPaise(totalPaise, nums.map(() => 1));
    const low = Math.min(...shares), high = Math.max(...shares);
    return { shares, error: null, summary: totalPaise ? `${low === high ? fmt(low) : `${fmt(low)}–${fmt(high)}`} each` : "" };
  }

  if (method === "SHARES") {
    const total = nums.reduce((a, b) => a + b, 0);
    return {
      shares: splitPaise(totalPaise, nums),
      error: total > 0 ? null : "Give at least one person a share above 0.",
      summary: `${total} share${total === 1 ? "" : "s"} in total`,
    };
  }

  if (method === "PERCENTAGE") {
    const hundredths = nums.reduce((a, b) => a + Math.round(b * 100), 0); // avoid float drift
    const left = (10000 - hundredths) / 100;
    return {
      // Until it totals 100%, show the literal percentage of the amount rather than a rescaled split.
      shares: hundredths === 10000 ? splitPaise(totalPaise, nums) : nums.map(p => Math.round((totalPaise * p) / 100)),
      error: hundredths === 10000 ? null : left > 0 ? `Assign the remaining ${left}%.` : `Over by ${-left}%.`,
      summary: `${hundredths / 100}% assigned`,
    };
  }

  // EXACT
  const shares = nums.map(toPaise);
  const assigned = shares.reduce((a, b) => a + b, 0);
  const left = totalPaise - assigned;
  return {
    shares,
    error: left === 0 ? null : left > 0 ? `${fmt(left)} still unassigned.` : `Over by ${fmt(-left)}.`,
    summary: `${fmt(assigned)} of ${fmt(totalPaise)} assigned`,
  };
}

/**
 * Per-participant `value` sent to POST /expenses. EXACT stays in rupees (the server
 * converts to paise with toCents); EQUAL always sends weight 1.
 */
export function participantValues(method: SplitMethod, rawValues: string[]): number[] {
  return rawValues.map(v => (method === "EQUAL" ? 1 : Number(v || 0)));
}

/** Values that split the expense evenly in the given mode (used by "Split evenly"). */
export function evenValues(totalPaise: number, method: SplitMethod, n: number): string[] {
  if (!n) return [];
  if (method === "PERCENTAGE") return splitPaise(10000, Array(n).fill(1)).map(h => String(h / 100));
  if (method === "EXACT") return splitPaise(totalPaise, Array(n).fill(1)).map(p => (p / 100).toFixed(2));
  return Array(n).fill("1");
}

/**
 * Rebuilds the form's per-person inputs when editing a saved expense. The server stores `value` as
 * paise for EXACT and hundredths for PERCENTAGE/SHARES. Older rows stored raw percentages, sometimes
 * truncated (33.33 -> 33); those are rebuilt from the saved shares so they still total 100%.
 */
export function editValues(method: string, participants: { shareCents: number; value: number | null }[]): string[] {
  if (method === "EXACT" || method === "CUSTOM") return participants.map(p => (p.shareCents / 100).toFixed(2));
  if (method === "PERCENTAGE") {
    const sum = participants.reduce((a, p) => a + (p.value ?? 0), 0);
    if (sum === 10000) return participants.map(p => String((p.value ?? 0) / 100));
    if (sum === 100) return participants.map(p => String(p.value ?? 0));
    return splitPaise(10000, participants.map(p => p.shareCents)).map(h => String(h / 100));
  }
  if (method === "SHARES") return participants.map(p => String((p.value ?? 100) / 100));
  return participants.map(() => "");
}
