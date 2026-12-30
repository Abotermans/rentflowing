import { it, expect } from "vitest";
import { cashOutlook, projectRent } from "@/lib/loans/forecast";
import { recordedCash, type CostPayment } from "@/lib/loans/cash";
import { loanFile, readKey } from "@/lib/loans/files";
import type { IntegrityState } from "@/lib/integrity/types";
import type { Loan } from "@/lib/loans/ledger";

function splitRent() {
  const lease = {
    id: "lease", propertyId: "p", unitId: "a", primaryTenantId: "tenant", coTenantIds: [],
    startDate: "2027-01-01", endDate: "2027-01-31", dueDayOfMonth: 1, lifecycleStage: "active",
    monthlyRent: 1000, monthlyCharges: 0, rentFormula: 1,
  };
  const row = {
    id: "apt", propertyId: "p", leaseId: lease.id, tenantId: lease.primaryTenantId, unitId: "a",
    currencyCode: "EUR", itemType: "rent", dueDate: lease.startDate, periodMonth: "2027-01",
    cycleEndDate: lease.endDate, cycleIndex: 1, origin: "lease-schedule", status: "open",
    expectedAmount: 900, allocatedAmount: 0, outstandingAmount: 900,
  };
  const units = [{ id: "a", unitType: "apartment" }, { id: "b", unitType: "parking" }];
  return {
    ...source, leases: [lease], units: units.map(u => ({ ...u, propertyId: "p" })), costEntries: [],
    leaseUnitAssignments: units.map(u => ({
      unitId: u.id, leaseId: lease.id, startDate: lease.startDate, endDate: lease.endDate,
      rentShare: u.id === "a" ? 900 : 100, chargesShare: 0,
    })),
    receivableItems: [row, { ...row, id: "park", unitId: "b", expectedAmount: 100, outstandingAmount: 100 }],
    allocations: [], cashReceipts: [],
  } as unknown as IntegrityState;
}

it("honours complete unit splits in either order and never picks the first of conflicting bills", () => {
  const s = splitRent();
  const projection = (receivableItems: IntegrityState["receivableItems"], unitId?: string) => {
    const report = cashOutlook({ ...s, receivableItems }, [], [], "2027-01-01", { propertyId: "p", unitId });
    return [report.byCurrency.get("EUR")?.[0].income, report.warnings.size];
  };
  const [a, b] = s.receivableItems;
  for (const rows of [[a, b], [b, a]]) {
    expect(projection(rows)).toEqual([100000, 0]);
    expect(projection(rows, "a")).toEqual([90000, 0]);
    expect(projection(rows, "b")).toEqual([10000, 0]);
  }
  expect(projection([{ ...a, allocatedAmount: 900, outstandingAmount: 0, status: "paid" }, b])).toEqual([10000, 0]);
  expect(projection([a, { ...a, id: "duplicate" }])).toEqual([null, 1]);
  expect(projection([a, { ...b, currencyCode: "GBP" }])).toEqual([null, 1]);
});

it("keeps a final bill due after service ends without projecting more rent", () => {
  const s = splitRent();
  const closed = {
    ...s, leases: s.leases.map(l => ({
      ...l, lifecycleStage: "ended" as const, dueDayOfMonth: 10, moveOutActualDate: "2027-01-05",
    })),
    leaseUnitAssignments: s.leaseUnitAssignments.map(a => ({ ...a, endDate: "2027-01-05" })),
    receivableItems: s.receivableItems.map(r => ({ ...r, cycleEndDate: "2027-01-05", dueDate: "2027-01-10" })),
  };
  const result = cashOutlook(closed, [], [], "2027-01-06");
  expect(result.byCurrency.get("EUR")?.map(m => m.income)).toEqual([100000, ...Array(11).fill(0)]);
  expect(cashOutlook(closed, [], [], "2027-01-06", { propertyId: "p", unitId: "a" })
    .byCurrency.get("EUR")?.[0].income).toBe(90000);
});

it("forecasts only the remaining charge credit, never a refund or another tenant's credit", () => {
  const s = splitRent();
  const credit = { ...s.receivableItems[0], id: "credit", itemType: "charges-adjustment" as const,
    origin: "adjustment" as const, expectedAmount: -150, outstandingAmount: -120, creditedAmount: -30 };
  const source: IntegrityState = {
    ...s,
    receivableItems: [credit],
    leases: s.leases.map(l => ({ ...l, monthlyCharges: 100, endDate: "2027-03-31" })),
    leaseUnitAssignments: s.leaseUnitAssignments.map(a => ({ ...a, chargesShare: a.unitId === "a" ? 100 : 0, endDate: "2027-03-31" })),
    chargesReconciliations: [{ id: "s", leaseId: "lease", periodStart: "2026-01-01", periodEnd: "2026-12-31",
      delta: 150, receivableItemId: "credit", resolution: "carry-forward", provisionsCollected: 150,
      actualRecoverable: 0, notes: "", createdAt: "", updatedAt: "" }],
  };
  const projected = (data: IntegrityState) =>
    cashOutlook(data, [], [], "2027-01-01").byCurrency.get("EUR")!.slice(0, 3).map(m => m.income);
  expect(projected(source)).toEqual([100000, 108000, 110000]);
  expect(credit.outstandingAmount).toBe(-120);
  const replay = projectRent(source, "2027-01-01", "2027-03-31").state;
  expect(projected(replay)).toEqual(projected(source));
  expect(projected({ ...source, chargesReconciliations: [{ ...source.chargesReconciliations![0], resolution: "refund" }] })[0]).toBe(110000);
  for (const mismatch of [{ tenantId: "other" }, { currencyCode: "GBP" }, { propertyId: "other" }])
    expect(projected({ ...source, receivableItems: [{ ...credit, ...mismatch }] })[0]).toBe(110000);
});

it("does not report zero payments or a net cash figure before an imported balance", () => {
  const loan = {
    status: "active", currency: "EUR", schedule: [], payments: [],
    terms: { imported: true, startDate: "2024-02-01", balanceDate: "2026-05-01" },
    shares: [{ propertyId: "p", effectiveDate: "2026-05-01", weight: 1 }],
  } as unknown as Loan;
  const cash = recordedCash(splitRent(), [loan], [], "EUR", "2026-03-01", "2026-03-31");
  expect(cash).toMatchObject({ income: 0, repayments: null, net: null });
});

it("reconciles cents across reporting windows and distinguishes unknown unit income from zero", () => {
  const s = splitRent();
  const state = {
    ...s,
    receivableItems: [{ ...s.receivableItems[0], expectedAmount: 1000, allocatedAmount: 1000, outstandingAmount: 0, status: "paid" }],
    cashReceipts: ["2027-01-15", "2027-02-15"].map((paymentDate, i) => ({
      id: String(i), currencyCode: "EUR", paymentDate, status: "matched",
    })),
    allocations: [500.05, 499.95].map((allocatedAmount, i) => ({
      cashReceiptId: String(i), receivableItemId: "apt", allocatedAmount,
    })),
  } as unknown as IntegrityState;
  const cash = (unitId?: string, start = "2027-01-01", end = "2027-02-28", data = state) =>
    recordedCash(data, [], [], "EUR", start, end, { propertyId: "p", unitId });
  for (const id of ["a", "b"]) {
    expect(cash(id).income).toBe(id === "a" ? 90000 : 10000);
    expect(cash(id, undefined, "2027-01-31").income! + cash(id, "2027-02-01").income!).toBe(cash(id).income);
  }
  const broken = { ...state, leaseUnitAssignments: state.leaseUnitAssignments.map(u => ({ ...u, rentShare: null })) };
  expect(cash(undefined, undefined, undefined, broken)).toMatchObject({ income: 100000, unassignedIncome: 100000 });
  expect(cash("a", undefined, undefined, broken)).toMatchObject({ income: null, net: null, warnings: new Set(["lease"]) });
  expect(cash("a", "2027-03-01", "2027-03-31", broken)).toMatchObject({ income: 0, net: 0 });
});

const entry = {
  id: "cost",
  propertyId: "p",
  unitId: null,
  amount: 1000,
  startDate: "2026-01-31",
  status: "active",
  frequency: "quarterly",
  currencyCode: "EUR",
};
const item = {
  propertyId: "p",
  unitId: "a",
  currencyCode: "EUR",
  itemType: "rent",
  dueDate: "2026-01-02",
  origin: "manual",
  status: "paid",
  allocatedAmount: 200,
  outstandingAmount: 0,
};
const source = {
  properties: [{ id: "p", currencyCode: "EUR", isPartiallyOwned: true, milliemeBase: 1000 }],
  units: [{ id: "a", propertyId: "p", milliemeShares: { general: 45 } }],
  costEntries: [
    entry,
    { ...entry, id: "once", recognitionMode: "amortized", frequency: "one-off", unitId: "a", amount: 1200 },
  ],
  costAllocationResults: [{ costEntryId: "cost", unitId: "a", allocatedAmount: 45 }],
  leases: [],
  leaseUnitAssignments: [],
  amendments: [],
  amendmentChanges: [],
  receivableItems: [
    { ...item, id: "rent" },
    { ...item, id: "historical" },
    { ...item, itemType: "deposit", id: "deposit" },
  ],
  cashReceipts: [
    { id: "bank", paymentDate: "2026-02-01", currencyCode: "EUR", status: "matched" },
    { id: "bad", paymentDate: "2026-02-01", currencyCode: "EUR", status: "reversed" },
  ],
  allocations: ["rent", "deposit"]
    .map((receivableItemId) => ({ cashReceiptId: "bank", receivableItemId, allocatedAmount: 200 }))
    .concat([{ cashReceiptId: "bad", receivableItemId: "rent", allocatedAmount: 200 }]),
} as unknown as IntegrityState;
const payment = {
  id: "cash",
  property_id: "p",
  cost_entry_id: "cost",
  currency: "EUR",
  paid_on: "2026-02-12",
  due_on: "2026-01-31",
  amount: 4500,
  unit_amounts: { a: 4500 },
  reversed_on: "2026-03-01",
} as CostPayment;
it("records the bank dates, excludes synthetic paid rows, deposits and reversed receipts", () => {
  const cash = (m: string) =>
    recordedCash(source, [], [payment], "EUR", "2026-" + m + "-01", "2026-" + m + "-28", {
      propertyId: "p",
      unitId: "a",
    });
  expect(cash("01").net).toBe(0);
  expect(cash("02")).toMatchObject({ income: 20000, expenses: 4500, net: 15500 });
  expect(cash("03").net).toBe(4500);
});
it("excludes cancelled bills from recorded cash without dropping valid allocations on the same receipt", () => {
  const cancelled = { ...source.receivableItems[0], id: "cancelled", status: "cancelled" as const };
  const data = {
    ...source,
    receivableItems: [...source.receivableItems, cancelled],
    allocations: [...source.allocations, { ...source.allocations[0], receivableItemId: cancelled.id }],
  };
  for (const scope of [undefined, { propertyId: "p" }, { propertyId: "p", unitId: "a" }]) {
    expect(recordedCash(data, [], [], "EUR", "2026-02-01", "2026-02-28", scope))
      .toMatchObject({ income: 20000, net: 20000, unassignedIncome: 0, warnings: new Set() });
  }
});
it("forecasts quarterly owner costs, cash once for amortization, skips prepaid costs, respects partial repayments", () => {
  const due = { principal: 10000, fees: 150, interest: 200, insurance: 100, dueDate: "2026-02-01" };
  const loan = {
    status: "active",
    tracking: "actual",
    terms: {},
    currency: "EUR",
    shares: [{ propertyId: "p", unitId: "a", effectiveDate: "2026-01-01", weight: 1 }],
    schedule: [due],
    payments: [{ ...due, due_date: due.dueDate, paid_on: "2026-01-03", principal: 5000 }],
  } as unknown as Loan;
  const scope = { propertyId: "p", unitId: "a" };
  const report = cashOutlook(
    source,
    [loan],
    [{ ...payment, reversed_on: null, paid_on: "2026-01-03" }],
    "2026-01-03",
    scope,
  );
  expect(report.byCurrency.get("EUR")?.map((m) => m.net)).toEqual([
    -120000, -5000, 0, -4500, 0, 0, -4500, 0, 0, -4500, 0, 0,
  ]);
});
it("allows only valid, nonempty document types and creates path-safe filenames", () => {
  const info = loanFile(new File(["x"], "Prêt 1.PDF", { type: "application/pdf" }), "contract");
  expect(readKey(info.key)).toEqual({ category: "contract", filename: "Pret_1.pdf" });
  expect(() => loanFile(new File([], "x.pdf"), "other")).toThrow();
  expect(() => loanFile(new File(["x"], "x.exe"), "other")).toThrow();
  expect(() => loanFile(new File(["x"], "x.pdf", { type: "text/html" }), "other")).toThrow();
});
