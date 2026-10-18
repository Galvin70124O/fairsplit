import { describe, it, expect } from "vitest";
import { forecastMonth } from "./forecast.js";

describe("forecastMonth", () => {
  it("uses the daily pace from day 7 on", () => {
    const f = forecastMonth({ spentCents: 100000, day: 10, daysInMonth: 30, previousMonthsCents: [999999, 999999, 999999] });
    expect(f).toMatchObject({ projectedCents: 300000, paceCents: 300000, blended: false });
    expect(f.method).toContain("/day × 30 days");
  });
  it("blends with the 3-month average before day 7", () => {
    // day 2 of 30: pace = 20000/2*30 = 300000; avg = 140000; w = 2/7
    const f = forecastMonth({ spentCents: 20000, day: 2, daysInMonth: 30, previousMonthsCents: [120000, 140000, 160000] });
    expect(f.blended).toBe(true);
    expect(f.projectedCents).toBe(Math.round((2 / 7) * 300000 + (5 / 7) * 140000));
    expect(f.method).toMatch(/29% with the pace and 71% with your 3-month average/);
  });
  it("uses only the last 3 previous months", () => {
    const a = forecastMonth({ spentCents: 7000, day: 1, daysInMonth: 31, previousMonthsCents: [1, 2, 3, 30000, 30000, 30000] });
    const b = forecastMonth({ spentCents: 7000, day: 1, daysInMonth: 31, previousMonthsCents: [30000, 30000, 30000] });
    expect(a.projectedCents).toBe(b.projectedCents);
  });
  it("falls back to pace alone when there is no history", () => {
    expect(forecastMonth({ spentCents: 3000, day: 3, daysInMonth: 30, previousMonthsCents: [0, 0, 0] }))
      .toMatchObject({ projectedCents: 30000, blended: false });
  });
  it("never projects less than is already spent, and returns whole paise", () => {
    const f = forecastMonth({ spentCents: 50000, day: 1, daysInMonth: 31, previousMonthsCents: [100, 100, 100] });
    expect(f.projectedCents).toBeGreaterThanOrEqual(50000);
    const g = forecastMonth({ spentCents: 1001, day: 7, daysInMonth: 31, previousMonthsCents: [] });
    expect(Number.isInteger(g.projectedCents)).toBe(true);
    expect(g.projectedCents).toBe(Math.round((1001 / 7) * 31));
  });
  it("handles the last day and zero spending", () => {
    expect(forecastMonth({ spentCents: 45000, day: 31, daysInMonth: 31, previousMonthsCents: [] }).projectedCents).toBe(45000);
    expect(forecastMonth({ spentCents: 0, day: 15, daysInMonth: 30, previousMonthsCents: [5000] }).projectedCents).toBe(0);
  });
});
