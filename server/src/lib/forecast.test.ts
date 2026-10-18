import { describe, it, expect } from "vitest";
import { forecastMonth, normaliseDescription, ShareItem } from "./forecast.js";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const item = (description: string, iso: string, rupees: number): ShareItem => ({ description, date: d(iso), shareCents: Math.round(rupees * 100) });
/** Rent on the 2nd and electricity on the 22nd of July, August and September. */
const history = ["07", "08", "09"].flatMap(m => [
  item(`Room rent, ${m === "07" ? "July" : m === "08" ? "August" : "September"}`, `2026-${m}-02`, 4800),
  item("Electricity bill (BESCOM)", `2026-${m}-22`, m === "09" ? 442 : 500),
]).concat([item("Bowling", "2026-07-15", 310), item("Cinema", "2026-08-15", 310), item("Go-karting", "2026-09-15", 310)]); // variable: a different one-off each month

describe("normaliseDescription", () => {
  it("ignores case, month names, years and punctuation", () => {
    expect(normaliseDescription("Room rent, October")).toBe(normaliseDescription("ROOM RENT - September 2026"));
    expect(normaliseDescription("Mess fee, Sept")).toBe("mess fee");
    expect(normaliseDescription("DMart groceries")).not.toBe(normaliseDescription("DMart"));
  });
});

describe("forecastMonth", () => {
  it("does not multiply recurring bills paid early in the month", () => {
    // 10 Oct: rent paid on the 1st, ₹1,000 of variable spending. The old pace method gave 5800/10 × 31 = ₹17,980.
    const f = forecastMonth({ today: d("2026-10-10"), items: [...history, item("Room rent, October", "2026-10-01", 4800), item("Groceries", "2026-10-05", 1000)] });
    expect(f.fixedPaidCents).toBe(480000);
    expect(f.variableSoFarCents).toBe(100000);
    expect(f.variableProjectedCents).toBe(Math.round((100000 / 10) * 21));
    // Electricity hasn't been paid yet, so it is expected at September's amount.
    expect(f.fixedExpectedCents).toBe(44200);
    expect(f.projectedCents).toBe(480000 + 44200 + 100000 + 210000);
    expect(f.recurring.sort()).toEqual(["electricity bill bescom", "room rent"]);
  });

  it("adds an unpaid recurring bill exactly once", () => {
    const base = forecastMonth({ today: d("2026-10-20"), items: [...history] });
    expect(base.fixedExpectedCents).toBe(480000 + 44200); // rent and electricity, neither paid yet
    const paid = forecastMonth({ today: d("2026-10-20"), items: [...history, item("Electricity bill (BESCOM)", "2026-10-19", 460)] });
    expect(paid.fixedPaidCents).toBe(46000);
    expect(paid.fixedExpectedCents).toBe(480000); // electricity is no longer expected; nothing counted twice
  });

  it("needs 2 of the previous 3 months to call something recurring", () => {
    const items = [item("Movie night", "2026-09-12", 500), item("Movie night", "2026-10-03", 500)];
    const f = forecastMonth({ today: d("2026-10-10"), items });
    expect(f.recurring).toEqual([]);
    expect(f.variableSoFarCents).toBe(50000);
  });

  it("works with no history at all", () => {
    const f = forecastMonth({ today: d("2026-10-03"), items: [item("Rent", "2026-10-01", 4800), item("Groceries", "2026-10-02", 300)] });
    expect(f).toMatchObject({ fixedPaidCents: 0, fixedExpectedCents: 0, blended: false, recurring: [] });
    expect(f.variableSoFarCents).toBe(510000);
    expect(f.projectedCents).toBe(510000 + Math.round((510000 / 3) * 28));
    expect(f.method).toMatch(/recurring bills/);
  });

  it("blends the variable pace with the 3-month average in the first week", () => {
    // Day 2: ₹400 variable so far (₹200/day). History: one ₹310 outing per month, ≈ ₹10/day.
    const f = forecastMonth({ today: d("2026-10-02"), items: [...history, item("Pizza", "2026-10-01", 400)] });
    expect(f.blended).toBe(true);
    const avg = (31000 / 31 + 31000 / 31 + 31000 / 30) / 3; // July, Aug (31 days), Sept (30)
    const pace = (2 / 7) * (40000 / 2) + (5 / 7) * avg;
    expect(f.variablePerDayCents).toBe(Math.round(pace));
    expect(f.variableProjectedCents).toBe(Math.round(pace * 29));
    expect(f.method).toMatch(/blended 29% with this month's pace/);
  });

  it("never projects less than is already spent, and returns whole paise", () => {
    const f = forecastMonth({ today: d("2026-10-31"), items: [...history, item("Room rent, October", "2026-10-01", 4800), item("Odd", "2026-10-30", 10.01)] });
    expect(f.projectedCents).toBeGreaterThanOrEqual(480000 + 1001);
    expect(f.variableProjectedCents).toBe(0); // last day: nothing left to project
    for (const k of ["projectedCents", "fixedPaidCents", "fixedExpectedCents", "variableSoFarCents", "variableProjectedCents"] as const)
      expect(Number.isInteger(f[k])).toBe(true);
  });
});

describe("forecastMonth with recurring templates", () => {
  const rentTpl = { id: "t-rent", description: "Room rent", myShareCents: 480000, nextRunAt: d("2026-10-25") };
  it("adds a template's bill once when it hasn't been created yet this month", () => {
    const f = forecastMonth({ today: d("2026-10-20"), items: [...history], templates: [rentTpl] });
    // Rent comes from the template (₹4,800); electricity still comes from the description heuristic. Rent is not counted twice.
    expect(f.fixedExpectedCents).toBe(480000 + 44200);
  });
  it("counts a bill created by the template as paid, even with a description the heuristic wouldn't match", () => {
    const bill = { ...item("Hostel dues", "2026-10-25", 4800), recurringId: "t-rent" };
    const f = forecastMonth({ today: d("2026-10-26"), items: [bill], templates: [{ ...rentTpl, nextRunAt: d("2026-11-25") }] });
    expect(f).toMatchObject({ fixedPaidCents: 480000, fixedExpectedCents: 0, variableSoFarCents: 0 });
  });
  it("doesn't expect a template whose next bill falls in a later month", () => {
    const f = forecastMonth({ today: d("2026-10-20"), items: [], templates: [{ ...rentTpl, nextRunAt: d("2026-11-01") }] });
    expect(f.fixedExpectedCents).toBe(0);
  });
});
