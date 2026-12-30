import { it, expect } from "vitest";
import { investment, latestValue } from "@/lib/loans/value";

it("keeps unit and property observations separate, uses the latest eligible date and never annualises a partial period", () => {
  const property = {
    id: "p",
    property_id: "building",
    unit_id: null,
    currency: "EUR",
    effective_date: "2026-01-01",
    valuation: 30000000,
    purchase: 18000000,
    acquired: "2025-01-01",
    equity: 6000000,
    registration: 1000000,
    renovation: 600000,
    notary: 400000,
  };
  const unit = { ...property, unit_id: "a", valuation: 20000000 };
  const history = [property, unit, { ...property, effective_date: "2026-07-01", valuation: 32000000 }];
  expect(latestValue(history, { propertyId: "building" }, "2026-02-01")).toEqual(property);
  expect(latestValue(history, { propertyId: "building", unitId: "a" }, "2026-12-01")).toEqual(unit);
  expect(latestValue(history, { propertyId: "building" }, "2025-12-31")).toBeUndefined();
  expect(investment(property, 15000000, 1200000, "2026-01-01")).toEqual({
    netValue: 15000000,
    ltv: 0.5,
    periodYield: 0.06,
    invested: 20000000,
  });
  expect(investment(property, 15000000, 1200000, "2024-01-01").periodYield).toBeNull();
});
