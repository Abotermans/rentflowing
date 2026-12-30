import { describe, it, expect } from "vitest";
import { buildSchedule, type LoanTerms, paymentDate } from "@/lib/loans/schedule";
import { proposeShares, distribute, allocationOn } from "@/lib/loans/allocation";

const terms: LoanTerms = {
  opening: 10_000_000,
  balanceDate: "2023-12-31",
  firstDue: "2024-01-31",
  maturity: "2043-12-31",
  annualRate: 3,
  frequency: 1,
  method: "annuity",
  insurance: 0,
  fees: 0,
};

describe("loan schedule in cents", () => {
  it("matches the 20-year 3% reference and anchors to the original day", () => {
    const rows = buildSchedule(terms);
    expect(rows).toHaveLength(240);
    expect(rows.slice(0, 3).map((r) => [r.dueDate, r.principal, r.interest, r.closing])).toEqual([
      ["2024-01-31", 30460, 25000, 9969540],
      ["2024-02-29", 30536, 24924, 9939004],
      ["2024-03-31", 30612, 24848, 9908392],
    ]);
    expect(rows.at(-1)?.closing).toBe(0);
    expect(paymentDate("2024-02-29", 12)).toBe("2025-02-28");
  });

  it.each(["annuity", "linear", "bullet"] as const)("reconciles %s rates and frequencies", (method) => {
    for (const frequency of [1, 3, 12] as const) {
      for (const annualRate of [0, 3.25, 7.875]) {
        const input = {
          ...terms,
          method,
          frequency,
          annualRate,
          opening: 25000001,
          maturity: paymentDate(terms.firstDue, 24 * frequency),
          fees: 20,
          insurance: 3310,
        };
        const rows = buildSchedule(input);
        expect(rows).toEqual(buildSchedule(input));
        expect(rows.reduce((sum, r) => sum + r.principal, 0)).toBe(input.opening);
        expect(rows.at(-1)?.closing).toBe(0);
        rows.forEach((row, i) => {
          expect(row.opening).toBe(i ? rows[i - 1].closing : input.opening);
          expect(row.total).toBe(row.interest + row.principal + 3330);
          expect(row.interest).toBe(Math.round((row.opening * annualRate * frequency) / 1200));
          if (method === "bullet" && i < 24) expect(row.principal).toBe(0);
          if (method === "linear") expect(Math.abs(row.principal - input.opening / 25)).toBeLessThan(1);
          if (method === "annuity" && i < 24) expect(row.total).toBe(rows[0].total);
        });
      }
    }
  });

  it("imports only the remaining term and exposes an adjusted final payment", () => {
    const rows = buildSchedule({
      ...terms,
      opening: 10000,
      annualRate: 0,
      paymentOverride: 3000,
      balanceDate: "2043-09-30",
      firstDue: "2043-10-31",
    });
    expect(rows.map((r) => r.total)).toEqual([3000, 3000, 4000]);
  });

  it("requires a complete ordered manual schedule", () => {
    const row = { dueDate: terms.firstDue, principal: 500, interest: 100, fees: 0, insurance: 0 };
    const input = {
      ...terms,
      method: "manual" as const,
      opening: 1000,
      manual: [row, { ...row, dueDate: terms.maturity }],
    };
    expect(buildSchedule(input).at(-1)?.closing).toBe(0);
    expect(() => buildSchedule({ ...input, manual: [row] })).toThrow("manualMismatch");
    expect(() => buildSchedule({ ...input, manual: [row, row] })).toThrow("invalidDates");
  });

  it.each([
    { opening: 0 },
    { opening: 12.5 },
    { firstDue: "2024-02-30" },
    { annualRate: -1 },
    { paymentOverride: 1 },
    { paymentOverride: terms.opening },
    { maturity: "2025-01-20" },
  ])("rejects %o", (patch) => {
    expect(() => buildSchedule({ ...terms, ...patch })).toThrow();
  });
});

const property = { id: "p", portfolioId: "demo", currencyCode: "EUR", measurementSystem: "metric" as const };
const context = {
  portfolioId: "demo",
  currency: "EUR",
  opening: 20000000,
  properties: [property, { ...property, id: "q" }],
  units: [30, 15].map((general, i) => ({
    id: String(i),
    propertyId: "p",
    surfaceArea: 50 + 25 * i,
    milliemeShares: { general },
  })),
};
const assets = context.units.map((u) => ({ propertyId: u.propertyId, unitId: u.id }));
const whole = { propertyId: "p", unitId: null };

describe("loan allocation", () => {
  it("uses the full owner's debt for 45/1000, not 4.5% of the debt", () => {
    const shares = proposeShares(assets, "ownership", context);
    expect([...distribute(context.opening, shares)]).toEqual([
      ["p:0", 13333333],
      ["p:1", 6666667],
    ]);
  });
  it.each([3, 7, 45])("splits cents deterministically across %i units", (count) => {
    const shares = Array.from({ length: count }, (_, i) => ({ ...whole, unitId: String(i), weight: 1 }));
    for (const value of [0, 1, 12, 10000003]) {
      const split = distribute(value, shares);
      expect([...split.values()].reduce((a, b) => a + b, 0)).toBe(value);
      expect(distribute(value, [...shares].reverse())).toEqual(split);
    }
  });
  it("freezes the former split up to the day of a change", () => {
    const start = proposeShares(assets, "surface", context);
    const next = proposeShares([whole, { ...whole, propertyId: "q" }], "equal", context);
    const history = [
      { effectiveDate: "2025-01-01", shares: next },
      { effectiveDate: "2024-01-01", shares: start },
    ];
    expect(distribute(100, allocationOn(history, "2024-12-31")).get("p:0")).toBe(40);
    expect(distribute(100, allocationOn(history, "2025-01-01")).get("p:")).toBe(50);
    expect(() => allocationOn(history, "2023-12-31")).toThrow("missingDistribution");
    expect(() => allocationOn([...history, history[0]], "2025-01-01")).toThrow("invalidDates");
  });
  it.each(["percent", "amount", "purchase"] as const)("supports %s", (method) => {
    const total = method === "percent" ? 10000 : context.opening;
    const shares = proposeShares(assets, method, {
      ...context,
      values: { "p:0": total / 4, "p:1": (total * 3) / 4 },
    });
    expect(distribute(100, shares).get("p:1")).toBe(75);
  });
  it("prevents incomplete, overlapping, mixed currency and cross-portfolio distributions", () => {
    expect(() => proposeShares([...assets, whole], "equal", context)).toThrow("overlap");
    expect(() => proposeShares([whole, whole], "equal", context)).toThrow("invalidAssets");
    expect(() => proposeShares(assets, "equal", { ...context, portfolioId: "other" })).toThrow(
      "invalidProperty",
    );
    expect(() => proposeShares(assets, "equal", { ...context, currency: "GBP" })).toThrow("currencyMismatch");
    expect(() =>
      proposeShares(assets, "percent", { ...context, values: { "p:0": 9900, "p:1": 99 } }),
    ).toThrow("allocationMismatch");
    expect(() => proposeShares([whole], "surface", context)).toThrow("missingSurface");
    expect(() => proposeShares([whole], "ownership", context)).toThrow("missingShare");
  });
});
