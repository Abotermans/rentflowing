import { describe, expect, it } from "vitest";
import type { Lease, LeaseUnitAssignment, Property, Unit } from "@/types";
import type { AllocationRule, CostEntry } from "@/types/costs";
import type { ReceivableItem } from "@/types/receivables";
import type { IntegrityState } from "@/lib/integrity/types";
import { computeAllocations } from "@/lib/costAllocation";
import { buildCostOverview } from "@/lib/costOverview";
import { periodCostSplits } from "@/lib/costPeriodSplits";
import { recognizeCostAmountForPeriod } from "@/lib/costRecognition";
import { computeReconciliation, computeLeaseCostOverview, proRateAllocation } from "@/lib/chargesReconciliation";
import { getPropertyProfitability, getUnitProfitability, type Period, type ProfitabilityInputs } from "@/lib/profitability";
import { costAmount, costOccurrences } from "@/lib/loans/cash";

const quarter = { start: "2026-01-01", end: "2026-03-31" };
const february = { start: "2026-02-01", end: "2026-02-28" };
const property = { id: "p", currencyCode: "EUR", milliemeBase: 1000 } as Property;
const units = ["a", "b"].map((id, i): Unit => ({
  id, propertyId: "p", unitLabel: id, unitCode: id, currentStatus: "occupied",
  unitType: "apartment", floor: null, surfaceArea: null, bedrooms: 0, bathrooms: 0,
  furnished: false, baseRent: null, rentTiers: [], baseCharges: null, availableFrom: null,
  notes: "", createdAt: "2025-01-01", updatedAt: "2025-01-01",
  milliemeShares: { general: i ? 60 : 40, lift: i ? 300 : 100 },
}));
const lease = (id: string, unitId: string) => ({
  id, unitId, propertyId: "p", lifecycleStage: "active", startDate: "2025-01-01", endDate: "2027-01-01",
} as Lease);
const assignment = (leaseId: string, unitId: string) => ({
  leaseId, unitId, startDate: "2025-01-01", endDate: null,
} as LeaseUnitAssignment);
const invoice = (values: Partial<CostEntry> = {}) => ({
  id: "c", unitId: null, propertyId: "p", allocationRuleId: "r",
  startDate: quarter.start, endDate: quarter.end, frequency: "monthly", status: "active",
  recognitionMode: "immediate", amount: 100, currencyCode: "EUR", recoveryType: "tenant-recoverable",
  ...values,
} as CostEntry);

function fixture(cost: CostEntry, prop = property, overrides: Partial<AllocationRule> = {}): ProfitabilityInputs {
  const rule = { id: "r", propertyId: "p", method: "equal", includeUnavailableUnits: true, ...overrides } as AllocationRule;
  const rows = cost.unitId ? [] : computeAllocations(cost, rule, units, [], prop);
  return {
    units, leases: [lease("joint", "a")], assignments: units.map(u => assignment("joint", u.id)),
    receivables: [], receipts: [], allocations: [], costEntries: [cost], allocationRules: [rule],
    costAllocations: rows.map((row, i) => ({ ...row, id: String(i), createdAt: "", updatedAt: "" })),
  };
}

function reconcile(input: ProfitabilityInputs, win: Period) {
  return computeReconciliation(input.leases[0], win, [], [...input.costAllocations], [...input.costEntries], input);
}

describe("occurrence timing across reports", () => {
  it.each([null, "a"])("counts the full amount per occurrence for unitId=%s", unitId => {
    const cost = invoice({ unitId, allocationRuleId: unitId ? null : "r" });
    const input = fixture(cost);
    for (const [period, expected] of [[quarter, 300], [february, 100], [{ start: "2026-04-01", end: "2026-05-31" }, 0]] as const) {
      const report = getPropertyProfitability("p", input, property, period);
      expect(report.costs.totalActual).toBe(expected);
      expect(report.recovery.actualRecoverable).toBe(expected);
      expect(reconcile(input, period).actualRecoverable).toBe(expected);
      const reports = units.map(u => getUnitProfitability(u.id, input, property, period));
      expect(reports.reduce((sum, r) => sum + r.costs.totalActual, 0)).toBe(expected);
      expect(reports.reduce((sum, r) => sum + r.recovery.actualRecoverable, 0)).toBe(expected);
      expect(computeReconciliation(input.leases[0], period, [], [...input.costAllocations], [cost]).actualRecoverable)
        .toBe(unitId ? expected : expected / 2);
    }
    const overview = buildCostOverview([cost], input.costAllocations, [property], units);
    expect(overview.properties[0].total[0].amount).toBe(300);
    expect(overview.units.map(u => u.total[0].amount)).toEqual(unitId ? [300] : [150, 150]);
  });

  it.each([
    ["monthly", "2026-01-31", "2026-03-31", ["2026-01-31", "2026-02-28", "2026-03-31"]],
    ["quarterly", "2026-01-31", "2026-07-30", ["2026-01-31", "2026-04-30"]],
    ["yearly", "2024-02-29", null, ["2026-02-28"]],
    ["one-off", "2026-01-31", "2026-03-31", ["2026-01-31"]],
    ["custom", "2026-01-31", null, ["2026-01-31"]],
  ] as const)("anchors %s cash and recognition to the original due day", (frequency, startDate, endDate, expected) => {
    const win = { start: quarter.start, end: "2026-12-31" };
    const cost = invoice({ frequency, startDate, endDate });
    expect(costOccurrences(cost, win.start, win.end)).toEqual(expected);
    expect(recognizeCostAmountForPeriod(cost, cost.amount, win)).toBe(expected.length * 100);
    expect(reconcile(fixture(cost), win).actualRecoverable).toBe(expected.length * 100);
  });

  it("recognizes each amortized occurrence even after the final due date, without extra payments", () => {
    const cost = invoice({ endDate: "2026-02-01", recognitionMode: "amortized",
      amortizationStartDate: "2026-01-15", amortizationEndDate: "2026-02-14" });
    const input = fixture(cost);
    const march = { start: "2026-03-01", end: "2026-03-31" };
    expect(costOccurrences(cost, march.start, march.end)).toEqual([]);
    expect(getPropertyProfitability("p", input, property, march).costs.totalActual).toBe(50);
    expect(reconcile(input, march).actualRecoverable).toBe(50);
    expect(reconcile(input, quarter).actualRecoverable).toBe(200);
  });
});

describe("rule-based owner amounts", () => {
  it.each([["absolute", 400, [100, 300]], ["normalized", 100, [25, 75]]] as const)(
    "uses the correct owner key exactly once in %s mode", (mode, owner, expectedUnits) => {
      const prop = { ...property, isPartiallyOwned: true };
      const cost = invoice({ frequency: "one-off", amount: 1000 });
      const input = fixture(cost, prop, { method: "millieme", milliemeAllocationMode: mode, shareKey: "lift" });
      const state = { ...input, properties: [prop], costAllocationResults: input.costAllocations } as unknown as IntegrityState;
      const overview = buildCostOverview([cost], input.costAllocations, [prop], units, input.allocationRules);
      expect(overview.allocationExcesses).toEqual([]);
      expect(overview.properties[0].total[0].amount).toBe(owner);
      expect(costAmount(cost, state)).toBe(owner * 100);
      expect(units.map(u => costAmount(cost, state, { propertyId: "p", unitId: u.id }))).toEqual(expectedUnits.map(v => v * 100));
      expect(units.map(u => getUnitProfitability(u.id, input, prop, quarter).costs.totalActual)).toEqual(expectedUnits);
      expect(getPropertyProfitability("p", input, prop, quarter).costs.totalActual).toBe(owner);
      expect(getPropertyProfitability("p", input, prop, quarter).recovery.actualRecoverable).toBe(owner);
      expect(reconcile(input, quarter).actualRecoverable).toBe(owner);
      expect(costAmount({ ...cost, allocationRuleId: null, unitId: "b" }, state)).toBe(100000);
    },
  );
});

describe("per-lease recovery caps", () => {
  it.each([false, true])("caps the owner offset before aggregation (joint lease: %s)", joint => {
    const input = fixture(invoice({ unitId: "b", allocationRuleId: null, frequency: "one-off", amount: 200 }));
    if (!joint) {
      input.leases = units.map(u => lease(u.id, u.id));
      input.assignments = units.map(u => assignment(u.id, u.id));
    }
    input.receivables = units.flatMap(u => ["rent", "charges"].map(itemType => ({
      id: u.id + itemType, itemType, leaseId: joint ? "joint" : u.id, unitId: u.id, propertyId: "p",
      origin: "manual", currencyCode: "EUR", status: "paid", dueDate: "2026-01-01",
      expectedAmount: itemType === "rent" ? 500 : 100, allocatedAmount: itemType === "rent" ? 500 : 100,
    } as ReceivableItem)));
    const report = getPropertyProfitability("p", input, property, quarter);
    const byUnit = units.map(u => getUnitProfitability(u.id, input, property, quarter));
    expect(report.noi).toBe(joint ? 1000 : 900);
    expect(report.recovery).toMatchObject({
      actualRecoverable: 200, actualRecovered: joint ? 200 : 100, provisionsSurplus: joint ? 0 : 100,
      recoveryRatio: joint ? 1 : 0.5,
    });
    expect(byUnit.map(r => r.recovery.actualRecovered)).toEqual([0, joint ? 200 : 100]);
    expect(byUnit.reduce((sum, r) => sum + r.noi, 0)).toBe(report.noi);
  });

  it("does not carry a departing lease's surplus into the next lease on the same unit", () => {
    const input = fixture(invoice({ unitId: "a", allocationRuleId: null, endDate: "2026-02-28" }));
    input.leases = [{ ...lease("old", "a"), moveOutActualDate: "2026-01-31" }, { ...lease("new", "a"), startDate: "2026-02-01" }];
    input.assignments = input.leases.map(l => assignment(l.id, "a"));
    input.receivables = [{ id: "old", leaseId: "old", unitId: "a", propertyId: "p", itemType: "charges",
      dueDate: "2026-01-01", expectedAmount: 200, allocatedAmount: 200, status: "paid" } as ReceivableItem];
    expect(getPropertyProfitability("p", input, property, quarter).recovery.actualRecovered).toBe(100);
    expect(getUnitProfitability("a", input, property, quarter).recovery.provisionsSurplus).toBe(100);
  });

  it("uses the valid cash allocations once, even on legacy bills without a current lease row", () => {
    const input = fixture(invoice({ unitId: "b", allocationRuleId: null, frequency: "one-off" }));
    input.leases = [];
    input.assignments = [];
    input.receivables = [{ id: "charge", itemType: "charges", status: "paid", dueDate: quarter.start,
      propertyId: "p", unitId: "b", leaseId: "old", expectedAmount: 100, allocatedAmount: 100 } as ReceivableItem];
    input.receipts = [{ id: "bad", status: "reversed" } as ProfitabilityInputs["receipts"][number]];
    input.allocations = ([
      { cashReceiptId: "good", receivableItemId: "charge", allocatedAmount: 60, allocationType: "manual" },
      { cashReceiptId: "bad", receivableItemId: "charge", allocatedAmount: 25, allocationType: "manual" },
      { cashReceiptId: "offset", receivableItemId: "charge", allocatedAmount: 15, allocationType: "write-off" },
    ] as const).map(a => ({
      ...a, id: a.cashReceiptId, allocationDate: quarter.start, notes: "", createdAt: quarter.start, updatedAt: quarter.start,
    }));
    expect(getUnitProfitability("b", input, property, quarter).recovery.actualRecovered).toBe(60);
    expect(getPropertyProfitability("p", input, property, quarter).recovery.actualRecovered).toBe(60);
  });
});

it("conserves every unit and recovery cent over the year boundary, independent of row order", () => {
  const start = "2025-12-31", end = "2026-01-01";
  const cost = invoice({ startDate: start, endDate: null, amount: 100.02, frequency: "one-off",
    recognitionMode: "amortized", amortizationStartDate: start, amortizationEndDate: end });
  const input = fixture(cost);
  const periods = [{ start, end: start }, { start: end, end }, { start, end }];
  const portions = periods.map((period, i) => {
    if (i === 1) input.costAllocations = [...input.costAllocations].reverse();
    const report = getPropertyProfitability("p", input, property, period);
    const leaseCosts = computeLeaseCostOverview(input.leases[0], input.assignments, units,
      input.costAllocations, [cost], { windowOverride: period });
    const expected = i === 2 ? 100.02 : 50.01;
    expect(report.costs.totalActual).toBe(expected);
    expect(report.recovery.actualRecoverable).toBe(expected);
    expect(leaseCosts.totals.recoverable).toBe(expected);
    expect(reconcile(input, period).actualRecoverable).toBe(expected);
    const amounts = units.map(u => getUnitProfitability(u.id, input, property, period).costs.totalActual);
    expect(amounts).toEqual(leaseCosts.lines.map(row => row.proRatedRecoverable));
    expect(amounts).toEqual(units.map(u => proRateAllocation(input.costAllocations.find(a => a.unitId === u.id)!,
      cost, period, input.costAllocations)?.proRatedRecoverable));
    expect(amounts[0] + amounts[1]).toBeCloseTo(expected, 8);
    return amounts;
  });
  expect(portions).toEqual([[25.01, 25], [25, 25.01], [50.01, 50.01]]);
});

it("keeps unequal partial-recovery shares nonnegative and additive on every amortization day", () => {
  const start = "2026-01-01", end = "2026-01-17";
  const cost = invoice({ startDate: start, endDate: null, amount: 0.31, frequency: "one-off",
    recognitionMode: "amortized", amortizationStartDate: start, amortizationEndDate: end,
    recoveryType: "partially-recoverable", recoverablePercentage: 37 });
  const distinct = [1, 3, 5, 7].map((surfaceArea, i) => ({ ...units[0], id: String(i), surfaceArea }));
  const rule = { id: "r", propertyId: "p", method: "surface-area" } as AllocationRule;
  const rows = computeAllocations(cost, rule, distinct, [], property)
    .map((row, i) => ({ ...row, id: String(i), createdAt: "", updatedAt: "" }));
  const days = Array.from({ length: 17 }, (_, i) => {
    const date = `2026-01-${String(i + 1).padStart(2, "0")}`;
    const win = { start: date, end: date };
    const splits = periodCostSplits(cost, rows, win);
    for (const row of splits) {
      expect(row.proRatedRecoverable).toBeGreaterThanOrEqual(0);
      expect(row.proRatedOwnerBurden).toBeGreaterThanOrEqual(0);
      expect(row.proRatedRecoverable + row.proRatedOwnerBurden).toBeCloseTo(row.proRatedAllocated, 8);
    }
    expect(splits.reduce((sum, row) => sum + row.proRatedAllocated, 0))
      .toBeCloseTo(recognizeCostAmountForPeriod(cost, cost.amount, win), 8);
    return splits;
  });
  rows.forEach((row, i) => {
    expect(days.reduce((sum, splits) => sum + splits[i].proRatedAllocated, 0)).toBeCloseTo(row.allocatedAmount, 8);
    expect(days.reduce((sum, splits) => sum + splits[i].proRatedRecoverable, 0)).toBeCloseTo(row.recoverableAmount, 8);
  });
});
