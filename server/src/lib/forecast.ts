import { formatRupees } from "./money.js";

export type Forecast = {
  projectedCents: number; // expected total for the month, in paise (never below what's already spent)
  paceCents: number;      // straight-line projection from the daily pace
  blended: boolean;       // true when the 3-month average was mixed in
  method: string;         // plain-English explanation of how projectedCents was worked out
};

/**
 * Projects this month's spending. Daily pace = spent so far ÷ days elapsed × days in month. In the
 * first week the pace is noisy (one big bill on day 2 would project a huge month), so it is blended
 * with the average of the previous 3 months: the pace's weight grows from 1/7 on day 1 to 6/7 on day 6,
 * and from day 7 on the pace is used alone. Months with no spending still count in the average.
 */
export function forecastMonth({ spentCents, day, daysInMonth, previousMonthsCents }: {
  spentCents: number; day: number; daysInMonth: number; previousMonthsCents: number[];
}): Forecast {
  const elapsed = Math.min(Math.max(day, 1), daysInMonth);
  const perDay = spentCents / elapsed;
  const paceCents = Math.round(perDay * daysInMonth);
  const paceText = `${formatRupees(spentCents)} spent in ${elapsed} day${elapsed === 1 ? "" : "s"} is ${formatRupees(Math.round(perDay))}/day × ${daysInMonth} days = ${formatRupees(paceCents)}.`;
  const history = previousMonthsCents.slice(-3);
  const avg = history.length ? Math.round(history.reduce((a, b) => a + b, 0) / history.length) : 0;

  if (elapsed < 7 && history.some(v => v > 0)) {
    const w = elapsed / 7;
    const projectedCents = Math.max(spentCents, Math.round(w * paceCents + (1 - w) * avg));
    const pct = Math.round(w * 100);
    return {
      projectedCents, paceCents, blended: true,
      method: `Daily pace: ${paceText} Only ${elapsed} day${elapsed === 1 ? "" : "s"} in, so this is blended ${pct}% with the pace and ${100 - pct}% with your 3-month average of ${formatRupees(avg)}, giving ${formatRupees(projectedCents)}.`,
    };
  }
  const projectedCents = Math.max(spentCents, paceCents);
  return { projectedCents, paceCents, blended: false, method: `Daily pace: ${paceText}` };
}
