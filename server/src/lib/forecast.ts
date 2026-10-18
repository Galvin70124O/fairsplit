import { formatRupees } from "./money.js";

/** One of the user's shares of an expense. */
/** One of the user's shares of an expense; recurringId is set when a RecurringExpense template created it. */
export type ShareItem = { description: string; date: Date; shareCents: number; recurringId?: string | null };
/** An active recurring template the user is part of, with their share of each bill. */
export type Template = { id: string; description: string; myShareCents: number; nextRunAt: Date };

export type Forecast = {
  projectedCents: number;         // expected total for the month, in paise (never below what's already spent)
  fixedPaidCents: number;         // recurring bills already paid this month
  fixedExpectedCents: number;     // recurring bills not yet paid this month, at last time's amount
  variableSoFarCents: number;     // everything else spent so far
  variableProjectedCents: number; // variable spending expected over the rest of the month
  variablePerDayCents: number;    // the (possibly blended) daily pace used for the rest of the month
  blended: boolean;               // true when the 3-month average pace was mixed in (first 7 days)
  recurring: string[];            // normalised descriptions treated as recurring bills
  method: string;                 // one-line explanation
};

const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";
/**
 * Descriptions are compared case-insensitively, ignoring month names, years and punctuation,
 * so "Room rent, October" and "Room rent, September 2026" count as the same bill.
 */
export function normaliseDescription(d: string) {
  return d.toLowerCase()
    .replace(new RegExp(`\\b(${MONTHS})\\b`, "g"), " ")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const monthIndex = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/**
 * Projects this month's spending in two parts.
 * Fixed: an expense is a recurring bill if its description also appears in at least 2 of the previous
 * 3 months. Bills already paid count once; recurring bills not yet paid this month are added once, at
 * the amount from the most recent month they appeared in. They are never multiplied by a daily rate.
 * Variable: everything else. Spent so far + daily pace × remaining days. For the first 7 days the pace is
 * blended with the previous 3 months' average variable daily spend (pace weight = day / 7), as before.
 */
export function forecastMonth({ items, today, templates = [] }: { items: ShareItem[]; today: Date; templates?: Template[] }): Forecast {
  const y = today.getUTCFullYear(), m = today.getUTCMonth(), cur = y * 12 + m;
  const daysInMonth = daysIn(y, m);
  const day = Math.min(Math.max(today.getUTCDate(), 1), daysInMonth);
  const remaining = daysInMonth - day;

  // Which months (0 = this, 1..3 = previous) each normalised description appears in.
  const seen = new Map<string, Set<number>>();
  for (const it of items) {
    const back = cur - monthIndex(it.date);
    if (back < 0 || back > 3) continue;
    const key = normaliseDescription(it.description);
    if (!seen.has(key)) seen.set(key, new Set());
    seen.get(key)!.add(back);
  }
  // Templates are known bills, so they win over description matching: bills they created are fixed, and
  // descriptions they cover are left out of the heuristic so nothing is expected twice.
  const templateKeys = new Set(templates.map(t => normaliseDescription(t.description)));
  const heuristic = new Set([...seen].filter(([k, months]) => !templateKeys.has(k) && [1, 2, 3].filter(b => months.has(b)).length >= 2).map(([k]) => k));
  const recurring = new Set([...heuristic, ...templateKeys]);

  const isFixed = (it: ShareItem, key: string) => !!it.recurringId || recurring.has(key);
  const sumWhere = (pred: (it: ShareItem, back: number, key: string) => boolean) =>
    items.reduce((a, it) => { const back = cur - monthIndex(it.date), key = normaliseDescription(it.description); return pred(it, back, key) ? a + it.shareCents : a; }, 0);

  const fixedPaidCents = sumWhere((it, back, key) => back === 0 && isFixed(it, key));
  const variableSoFarCents = sumWhere((it, back, key) => back === 0 && !isFixed(it, key));

  // Templates whose bill for this month hasn't been created yet and is due before month end: add my share once.
  const monthEnd = Date.UTC(y, m + 1, 1);
  const billedThisMonth = new Set(items.filter(it => it.recurringId && cur - monthIndex(it.date) === 0).map(it => it.recurringId));
  let fixedExpectedCents = templates.filter(t => !billedThisMonth.has(t.id) && t.nextRunAt.getTime() < monthEnd).reduce((a, t) => a + t.myShareCents, 0);
  // Heuristic bills (no template) with nothing paid yet this month: add the most recent month's amount once.
  for (const key of heuristic) {
    const months = seen.get(key)!;
    if (months.has(0)) continue;
    const latest = [1, 2, 3].find(b => months.has(b))!;
    fixedExpectedCents += sumWhere((_, back, k) => back === latest && k === key);
  }

  // Variable pace, blended with history during the first week.
  const perDay = variableSoFarCents / day;
  const history = [1, 2, 3].map(back => {
    const hy = Math.floor((cur - back) / 12), hm = (cur - back) % 12;
    return sumWhere((it, b, key) => b === back && !isFixed(it, key)) / daysIn(hy, hm);
  });
  const hasHistory = items.some(it => { const b = cur - monthIndex(it.date); return b >= 1 && b <= 3; });
  const avgPerDay = history.reduce((a, b) => a + b, 0) / 3;
  const blended = day < 7 && hasHistory;
  const w = day / 7;
  const variablePerDay = blended ? w * perDay + (1 - w) * avgPerDay : perDay;
  const variableProjectedCents = Math.round(variablePerDay * remaining);

  const fixed = fixedPaidCents + fixedExpectedCents;
  const variable = variableSoFarCents + variableProjectedCents;
  const projectedCents = fixed + variable;
  const variablePerDayCents = Math.round(variablePerDay);

  const pace = blended
    ? `${formatRupees(variablePerDayCents)}/day (blended ${Math.round(w * 100)}% with this month's pace and ${100 - Math.round(w * 100)}% with your 3-month average)`
    : `${formatRupees(variablePerDayCents)}/day`;
  const method = `${formatRupees(fixed)} in recurring bills (${formatRupees(fixedPaidCents)} paid, ${formatRupees(fixedExpectedCents)} still due) + ` +
    `${formatRupees(variableSoFarCents)} variable so far + ${remaining} day${remaining === 1 ? "" : "s"} at ${pace}.`;

  return { projectedCents, fixedPaidCents, fixedExpectedCents, variableSoFarCents, variableProjectedCents, variablePerDayCents, blended, recurring: [...recurring], method };
}
