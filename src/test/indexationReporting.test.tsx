import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IntegrityState } from "@/lib/integrity/types";
import type { LeaseAmendment, LeaseAmendmentChange } from "@/types/amendments";
import { planAmendmentActivation } from "@/lib/amendmentActivationPlan";
import { getActiveLeaseForUnit, getLeaseAssignedUnits } from "@/lib/leaseAssignments";
import { displayedMonthlyPricing, displayedMonthlyRent, displayedMonthlyTotal } from "@/lib/leaseBillingDisplay";
import { expectedScheduledCycleAmount, getReceivableUnitAttribution } from "@/lib/receivableUnitAttribution";
import { recordedCash } from "@/lib/loans/cash";
import { getUnitProfitability } from "@/lib/profitability";
import { cashOutlook } from "@/lib/loans/forecast";
import { formatCurrency } from "@/lib/formatters";
import { getTranslation, type TranslationKey } from "@/i18n/translations";
import Reports from "@/pages/Reports";

let state: IntegrityState;
const csv = vi.hoisted(() => vi.fn());
vi.mock("@/lib/exportCsv", () => ({ exportToCSV: csv }));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ locale: "en", t: (key: TranslationKey) => getTranslation("en", key) }),
}));
vi.mock("@/context/AppContext", () => ({
  useAppData: () => ({
    ...state,
    getGuaranteeByLease: () => null,
    getLeaseAssignedUnits: (id: string, options: Parameters<typeof getLeaseAssignedUnits>[3]) =>
      getLeaseAssignedUnits(id, state.leaseUnitAssignments, state.units, options),
    getActiveLeaseAssignmentForUnit: (id: string, date: string) =>
      getActiveLeaseForUnit(id, state.leases, state.leaseUnitAssignments, date),
    getActiveLease: (id: string, date: string) =>
      getActiveLeaseForUnit(id, state.leases, state.leaseUnitAssignments, date)?.lease,
  }),
}));

const startDate = "2025-01-01", endDate = "2026-12-31", effectiveDate = "2026-02-01";
const stamp = { updatedAt: "2026-01-10T00:00:00Z", createdAt: "2026-01-10T00:00:00Z" };
const indexation = (cap: number | null) => ({
  indexationEnabled: true, indexationBaseDate: startDate, indexationFrequency: "yearly",
  indexationBaseIndex: 100, indexationCurrentIndex: 110, indexationCapPercent: cap,
  indexationRoundingMode: "nearest-cent", indexationNotes: "",
});

function fixture(cap: number | null = null) {
  return {
    leases: [{
      id: "l", leaseReference: "INDEXED", lifecycleStage: "active", propertyId: "p", unitId: "a",
      primaryTenantId: "t", billingTenantId: "t", tenantIds: ["t"], coTenantIds: [],
      monthlyRent: 1000, monthlyCharges: 0, rentFormula: 1, dueDayOfMonth: 1,
      startDate, endDate, ...indexation(cap), ...stamp,
    }],
    properties: [{ id: "p", name: "Brussels", countryCode: "BE", currencyCode: "EUR" }],
    units: [{ id: "a", propertyId: "p", unitType: "apartment", unitCode: "APT" },
      { id: "b", propertyId: "p", unitType: "parking", unitCode: "PARK" }],
    tenants: [{ id: "t", status: "active", firstName: "Alex", lastName: "Test", ...stamp }],
    leaseUnitAssignments: [{ id: "original", leaseId: "l", unitId: "a", rentShare: 1000,
      chargesShare: 0, startDate, endDate, ...stamp }],
    amendments: [], amendmentChanges: [], allocations: [], cashReceipts: [], receivableItems: [],
    costEntries: [], guarantees: [], tickets: [],
  } as unknown as IntegrityState;
}

function schedule(source: IntegrityState, id: string, amendmentNumber: number,
  change: Pick<LeaseAmendmentChange, "fieldName" | "newValue" | "oldValue" | "metadata" | "changeType">,
): IntegrityState {
  const amendment: LeaseAmendment = {
    id, leaseId: "l", status: "scheduled", effectiveDate, amendmentNumber, title: id,
    reason: "", notes: "", signedDate: null, supersedesAmendmentId: null, ...stamp,
  };
  return {
    ...source, amendments: [...source.amendments, amendment],
    amendmentChanges: [...source.amendmentChanges, { id: "change-" + id, amendmentId: id, ...change, ...stamp }],
  };
}

function activate(source: IntegrityState, id: string): IntegrityState {
  let sequence = 0;
  const result = planAmendmentActivation(id, source, {
    businessDate: effectiveDate, timestamp: effectiveDate + "T12:00:00Z",
    genId: () => id + "-" + ++sequence, receivableLeadDays: 31,
  });
  if (result.ok === false) throw new Error(result.reason);
  const { lease, assignments, amendments, receivables, tenants } = result.plan;
  return { ...source, leases: [lease], leaseUnitAssignments: assignments, amendments, receivableItems: receivables, tenants };
}

afterEach(() => {
  vi.useRealTimers();
  csv.mockReset();
});

describe("08: historical indexation and recorded unit cash", () => {
  it("recognizes legacy disabled settings without inventing a cap on the indexed side", () => {
    const enabled: Partial<ReturnType<typeof indexation>> = indexation(null);
    delete enabled.indexationCapPercent;
    delete enabled.indexationRoundingMode;
    const source = schedule(fixture(), "disable", 1, {
      fieldName: "indexationSettings", oldValue: enabled, newValue: { indexationEnabled: false }, changeType: "set",
    });
    const lease = { ...source.leases[0], indexationEnabled: false };
    const context = { ...source, leases: [lease], assignments: source.leaseUnitAssignments,
      amendments: [{ ...source.amendments[0], status: "active" as const }] };
    const rent = (month: string, end: string, expectedAmount: number) => ({
      leaseId: "l", propertyId: "p", unitId: "a", itemType: "rent", origin: "lease-schedule",
      periodMonth: month, dueDate: month + "-01", cycleEndDate: month + "-" + end, expectedAmount,
    } as IntegrityState["receivableItems"][number]);
    for (const bill of [rent("2026-01", "31", 1100), rent("2026-02", "28", 1000)]) {
      expect(getReceivableUnitAttribution(bill, context)).toEqual({ kind: "direct", unitId: "a" });
    }
    expect(source.amendmentChanges[0].newValue).toEqual({ indexationEnabled: false });
  });

  it("does not infer an omitted old cap from the current lease even when the bill happens to match", () => {
    const applied = activate(schedule(fixture(), "cap", 1, {
      fieldName: "indexationSettings", oldValue: indexation(null), newValue: indexation(5), changeType: "set",
    }), "cap");
    const oldValue: Partial<ReturnType<typeof indexation>> = indexation(null);
    delete oldValue.indexationCapPercent;
    const context = { ...applied, assignments: applied.leaseUnitAssignments,
      amendmentChanges: [{ ...applied.amendmentChanges[0], oldValue }] };
    const bill = { ...applied.receivableItems.find(r => r.dueDate === effectiveDate)!,
      periodMonth: "2026-01", dueDate: "2026-01-01", cycleEndDate: "2026-01-31" };
    expect(expectedScheduledCycleAmount(bill, applied.leases[0], context)).toBeNull();
    expect(getReceivableUnitAttribution(bill, context).kind).toBe("unavailable");
  });

  it.each([[null, 5, 1100, 1050], [5, null, 1050, 1100], [0, 7, 1000, 1070], [7, 3, 1070, 1030]] as const)(
    "keeps paid January rent after the cap changes from %s to %s",
    (from, to, january, february) => {
      const source = schedule(fixture(from), "cap", 1, {
        fieldName: "indexationSettings", oldValue: indexation(from), newValue: indexation(to), changeType: "set",
      });
      const paid = {
        ...source,
        receivableItems: [{ id: "jan", leaseId: "l", propertyId: "p", unitId: "a", tenantId: "t",
          periodMonth: "2026-01", dueDate: "2026-01-01", cycleEndDate: "2026-01-31",
          origin: "lease-schedule", itemType: "rent", currencyCode: "EUR", status: "paid",
          expectedAmount: january, allocatedAmount: january, outstandingAmount: 0 }],
        cashReceipts: [{ id: "cash", paymentDate: "2026-01-10", currencyCode: "EUR", status: "matched" }],
        allocations: [{ cashReceiptId: "cash", receivableItemId: "jan", allocatedAmount: january }],
      } as unknown as IntegrityState;
      const applied = activate(paid, "cap");
      expect(applied.receivableItems.find(r => r.dueDate === effectiveDate)?.expectedAmount).toBe(february);
      const closed = JSON.parse(JSON.stringify(applied)) as IntegrityState;
      closed.leases[0].lifecycleStage = "terminated";
      closed.leases[0].endDate = closed.leaseUnitAssignments[0].endDate = "2026-03-31";
      closed.amendments[0].status = "terminated";
      for (const s of [paid, applied, JSON.parse(JSON.stringify(applied)) as IntegrityState, closed]) {
        const bill = s.receivableItems.find(r => r.id === "jan")!;
        const context = { ...s, assignments: s.leaseUnitAssignments, receivables: s.receivableItems };
        expect(expectedScheduledCycleAmount(bill, s.leases[0], context)).toBe(january);
        expect(getReceivableUnitAttribution(bill, context)).toEqual({ kind: "direct", unitId: "a" });
        const cash = (unitId?: string) =>
          recordedCash(s, [], [], "EUR", "2026-01-01", "2026-01-31", { propertyId: "p", unitId });
        expect(cash("a").income).toBe(january * 100);
        expect(cash().unassignedIncome).toBe(0);
      }
      expect(displayedMonthlyRent(closed.leases[0], "2026-01-10", closed)).toBe(january);
      expect(displayedMonthlyRent(closed.leases[0], effectiveDate, closed)).toBe(february);
    },
  );
});

describe("09: time-limited assigned units in indexed reports", () => {
  it("keeps an amended bill unresolved when its cycle anchor is missing", () => {
    const applied = activate(schedule(fixture(), "cap", 1, {
      fieldName: "indexationSettings", oldValue: indexation(null), newValue: indexation(5), changeType: "set",
    }), "cap");
    const bill = applied.receivableItems.find(r => r.dueDate === effectiveDate)!;
    const lease = { ...applied.leases[0], startDate: "" };
    const inputs = { ...applied, leases: [lease], assignments: applied.leaseUnitAssignments };
    expect(expectedScheduledCycleAmount(bill, lease, inputs)).toBeNull();
    expect(getReceivableUnitAttribution(bill, inputs)).toEqual({ kind: "unavailable", unitIds: ["a"] });
  });

  it("attributes rent and charges for a cycle starting after parking expires, despite an earlier due date", () => {
    const source = fixture();
    source.leases[0].startDate = source.leaseUnitAssignments[0].startDate = "2025-01-15";
    source.leases[0].dueDayOfMonth = 3;
    source.leases[0].monthlyCharges = source.leaseUnitAssignments[0].chargesShare = 50;
    const applied = activate(schedule(source, "parking", 1, {
      fieldName: "unitAssignments", changeType: "add", oldValue: null,
      newValue: { rentShare: 100, chargesShare: 20 },
      metadata: { unitId: "b", endDate: "2026-03-14", originalLeaseEndDate: endDate },
    }), "parking");
    const bills = applied.receivableItems.filter(r => r.dueDate === "2026-03-03");
    expect(bills.map(r => [r.itemType, r.expectedAmount, r.cycleEndDate])).toEqual([
      ["rent", 1100, "2026-04-14"], ["charges", 50, "2026-04-14"],
    ]);
    const paid = {
      ...applied,
      receivableItems: bills.map(r => ({ ...r, status: "paid", allocatedAmount: r.expectedAmount, outstandingAmount: 0 })),
      cashReceipts: [{ id: "cash", paymentDate: "2026-04-02", currencyCode: "EUR", status: "matched" }],
      allocations: bills.map(r => ({ cashReceiptId: "cash", receivableItemId: r.id, allocatedAmount: r.expectedAmount })),
    } as unknown as IntegrityState;
    const inputs = { ...paid, assignments: paid.leaseUnitAssignments, receivables: paid.receivableItems,
      receipts: paid.cashReceipts, costAllocations: [] };
    const period = { start: "2026-04-01", end: "2026-04-30" };
    const cash = (unitId?: string) =>
      recordedCash(paid, [], [], "EUR", period.start, period.end, { propertyId: "p", unitId });
    expect(cash()).toMatchObject({ income: 115000, unassignedIncome: 0 });
    expect(cash("a").income).toBe(115000);
    expect(cash("b").income).toBe(0);
    expect(getUnitProfitability("a", inputs, paid.properties[0], period).revenue.receivedRent).toBe(1100);
    expect(getUnitProfitability("b", inputs, paid.properties[0], period).revenue.receivedRent).toBe(0);
  });

  it("reconciles decimal shares and keeps an explicit lease total authoritative", () => {
    const source = fixture();
    const dated = activate(schedule({
      ...source, leases: [{ ...source.leases[0], monthlyRent: 800.1 }],
      leaseUnitAssignments: [{ ...source.leaseUnitAssignments[0], rentShare: 800.1 }],
    }, "parking", 1, {
      fieldName: "unitAssignments", changeType: "add", oldValue: null,
      newValue: { rentShare: 100.2, chargesShare: 0 },
      metadata: { unitId: "b", endDate: "2026-02-28", originalLeaseEndDate: endDate },
    }), "parking");
    const pricing = (s: IntegrityState) =>
      displayedMonthlyPricing(s.leases[0], effectiveDate, s, s.leaseUnitAssignments);
    expect(pricing(dated).unitRentShares).toEqual(new Map([["a", 880.11], ["b", 110.22]]));
    const override = { ...dated, amendmentChanges: [...dated.amendmentChanges, {
      ...dated.amendmentChanges[0], id: "override", fieldName: "baseMonthlyRentTotal" as const,
      changeType: "set" as const, oldValue: 800.1, newValue: 1150,
    }] };
    expect(pricing(override)).toMatchObject({ rent: 1265, unitRentShares: null });
  });

  it.each([
    ["2026-02-28T22:59:00Z", "APT, PARK", 1210, 20],
    ["2026-02-28T23:00:00Z", "APT", 1100, 0],
  ] as const)("uses Brussels service dates in the tables and CSV at %s", (now, codes, rent, charges) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    state = activate(schedule(fixture(), "parking", 1, {
      fieldName: "unitAssignments", changeType: "add", oldValue: null,
      newValue: { rentShare: 100, chargesShare: 20 },
      metadata: { unitId: "b", endDate: "2026-02-28", originalLeaseEndDate: endDate },
    }), "parking");
    expect(state.leases[0].monthlyRent).toBe(1100);
    const date = charges ? "2026-02-28" : "2026-03-01";
    expect(displayedMonthlyRent(state.leases[0], date, state)).toBe(rent);
    expect(displayedMonthlyTotal(state.leases[0], date, state)).toBe(rent + charges);
    render(<MemoryRouter><Reports /></MemoryRouter>);
    const amount = (n: number) => formatCurrency(n, "EUR");
    const cells = within(screen.getByRole("row", { name: /INDEXED/ })).getAllByRole("cell");
    expect(cells.slice(4, 7).map(c => c.textContent)).toEqual([rent, charges, rent + charges].map(amount));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(csv.mock.lastCall?.[2][0].slice(2, 7)).toEqual([codes, "Alex Test", amount(rent), amount(charges), amount(rent + charges)]);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Occupancy" }), { button: 0 });
    const unitRent = (name: RegExp) => within(screen.getByRole("row", { name })).getAllByRole("cell")[5].textContent;
    expect(unitRent(/APT/)).toBe(amount(1100));
    expect(unitRent(/PARK/)).toBe(charges ? amount(110) : "\u2014");
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(csv.mock.lastCall?.[2].map((row: string[]) => row[5])).toEqual([amount(1100), charges ? amount(110) : ""]);
  });
});

describe("10: same-day forecast amendment order", () => {
  it.each([
    ["z-first", 1, "a-second", 2],
    ["a-first", 1, "z-second", 1],
  ] as const)("applies %s (#%i) before %s (#%i) on every reload", (first, n1, second, n2) => {
    const rent = (newValue: number) => ({
      fieldName: "unitRentShare", changeType: "set", metadata: { unitId: "a" }, oldValue: 1000, newValue,
    } as const);
    const source = schedule(schedule(fixture(), first, n1, rent(1100)), second, n2, rent(1200));
    const live = activate(activate(source, first), second);
    expect(live.receivableItems.find(r => r.dueDate === effectiveDate)?.expectedAmount).toBe(1320);
    for (const amendments of [source.amendments, [...source.amendments].reverse()]) {
      for (const amendmentChanges of [source.amendmentChanges, [...source.amendmentChanges].reverse()]) {
        const snapshot = { ...source, amendments, amendmentChanges };
        const before = JSON.stringify(snapshot);
        const result = cashOutlook(snapshot, [], [], "2026-01-10");
        expect(result.warnings.size).toBe(0);
        expect(result.byCurrency.get("EUR")?.[1]).toMatchObject({ month: "2026-02", income: 132000 });
        expect(JSON.stringify(snapshot)).toBe(before);
      }
    }
  });
});
