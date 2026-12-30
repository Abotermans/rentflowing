import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Lease, LeaseUnitAssignment, Property, Unit } from "@/types";
import type { CashReceipt, ReceiptAllocation, ReceivableItem } from "@/types/receivables";
import { ReturnReport } from "@/components/profitability/ReturnReport";
import { getTranslation, type Locale, type TranslationKey } from "@/i18n/translations";
import { formatCurrency } from "@/lib/formatters";
import { defaultPeriod, getPropertyProfitability, getUnitProfitability, ytdPeriod, type ProfitabilityInputs } from "@/lib/profitability";
import { autoAllocate } from "@/lib/reconciliation";
import { generateLeaseReceivables } from "@/lib/leaseReceivables";
import AllocationRules from "@/pages/AllocationRules";

const property = { id: "p", name: "Building", status: "active", currencyCode: "EUR", countryCode: "BE", milliemeBase: 1000 } as Property;
const units = ["a", "b"].map((id, i): Unit => ({
  id, propertyId: "p", unitType: "apartment", unitCode: id, unitLabel: id, currentStatus: i ? "unavailable" : "vacant",
  milliemeShares: { general: i ? 750 : 250 },
  floor: null, surfaceArea: null, bedrooms: 0, bathrooms: 0, furnished: false, baseRent: null, rentTiers: [],
  baseCharges: null, availableFrom: null, notes: "", createdAt: "", updatedAt: "",
}));
const settings = vi.hoisted(() => ({ locale: "en" as Locale }));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ locale: settings.locale, t: (key: TranslationKey) => getTranslation(settings.locale, key) }),
}));
vi.mock("@/hooks/use-portfolio-write-access", () => ({ usePortfolioWriteAccess: () => true }));
vi.mock("@/components/shared/DeleteDialog", () => ({ DeleteDialog: () => null }));
vi.mock("@/context/AppContext", () => ({
  useAppData: () => ({
    properties: [property], units, leases: [], leaseUnitAssignments: [], getPropertyById: () => property,
    allocationRules: [{ id: "r", name: "Lift", propertyId: "p", method: "millieme", shareKey: "general",
      milliemeAllocationMode: "absolute", includeUnavailableUnits: false, applyOnlyToOccupiedUnits: false, notes: "" }],
    allocationRuleUnitShares: [], costEntries: [{ allocationRuleId: "r" }],
  }),
}));

it("06/07 - locks referenced terms, shows the property residual, and offers an editable new rule", () => {
  render(<AllocationRules />);
  fireEvent.click(screen.getByRole("button", { name: "Edit Rule" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Property-Level").closest("tr")).toHaveTextContent("75.00%");
  expect(dialog.getByText("a (a)").closest("tr")).toHaveTextContent("25.00%");
  expect(dialog.queryByText(/will be redistributed/)).not.toBeInTheDocument();
  expect(dialog.queryByText(/differs from base/)).not.toBeInTheDocument();
  expect(dialog.queryByText(getTranslation("en", "costs.normalizedShare"))).not.toBeInTheDocument();
  for (const field of [...dialog.getAllByRole("combobox"), ...dialog.getAllByRole("switch")]) expect(field).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: "Add Rule" }));
  for (const field of [...dialog.getAllByRole("combobox"), ...dialog.getAllByRole("switch")]) expect(field).toBeEnabled();
});

const today = "2026-06-22";
const december = { start: "2025-12-01", end: "2025-12-31" };
const rent = { id: "rent", itemType: "rent", dueDate: december.start, status: "open", expectedAmount: 900,
  outstandingAmount: 900, allocatedAmount: 0, currencyCode: "EUR", propertyId: "p", unitId: "a", tenantId: "t", leaseId: "l" } as ReceivableItem;
const receipt = { id: "cash", status: "unmatched", paymentDate: "2026-01-05", sourceType: "bank-transfer",
  amountReceived: 900, unmatchedAmount: 900, currencyCode: "EUR", leaseId: "l", tenantId: "t", unitId: "a", propertyId: "p" } as CashReceipt;
const empty: ProfitabilityInputs = {
  units, leases: [], assignments: [], receivables: [], receipts: [], allocations: [], costEntries: [], costAllocations: [],
};

describe("16 - rent by payment date vs payments on rent due", () => {
  it.each(["property", "unit"] as const)("counts December rent paid January 5 once in %s cash, without moving NOI", scope => {
    const { updatedReceipt, updatedReceivables, allocations } = autoAllocate(receipt, [rent], receipt.paymentDate, rent.id);
    expect(updatedReceipt.status).toBe("matched");
    const input = { ...empty, receipts: [updatedReceipt], receivables: updatedReceivables,
      allocations: allocations.map(a => ({ ...a, id: "allocation", createdAt: today, updatedAt: today })) };
    const report = (win: typeof december) => scope === "property" ? getPropertyProfitability("p", input, property, win)
      : getUnitProfitability("a", input, property, win);
    const current = report(ytdPeriod(today));
    expect(current.revenue).toMatchObject({ receivedRent: 900, billedRent: 0, collectedRent: 0, undatedRent: 0 });
    expect(current.noi).toBe(0);
    expect(report(december).revenue).toMatchObject({ receivedRent: 0, billedRent: 900, collectedRent: 900 });
    expect(report(december).noi).toBe(900);
    expect(report(defaultPeriod(today)).revenue.receivedRent).toBe(900);
    render(<ReturnReport scope={scope} report={current} period={current.period} preset="ytd" setPreset={vi.fn()} locale="en-GB" />);
    expect(screen.getByText("Collected rent").parentElement!.parentElement!)
      .toHaveTextContent(formatCurrency(900, "EUR", "en-GB").replace(/\s/g, " "));
    expect(screen.getByText("Payments on rent due in this period").parentElement!.parentElement!)
      .toHaveTextContent(formatCurrency(0, "EUR", "en-GB").replace(/\s/g, " "));
  });

  it("separates undated historical payments and excludes reversed receipts, write-offs and cancellations", () => {
    const bills = ["legacy", "reversed", "write-off", "cancelled"].map(id => ({
      ...rent, id, allocatedAmount: 900, outstandingAmount: 0, status: id === "cancelled" ? "cancelled" : "paid",
    } as ReceivableItem));
    const inputs = { ...empty, receivables: bills,
      receipts: bills.slice(1).map(({ id }) => ({ ...receipt, id, status: id === "reversed" ? "reversed" : "matched" } as CashReceipt)),
      allocations: bills.slice(1).map(({ id }) => ({ cashReceiptId: id, receivableItemId: id, allocatedAmount: 900,
        allocationType: id === "write-off" ? "write-off" : "manual" } as ReceiptAllocation)) };
    const report = getPropertyProfitability("p", inputs, property, defaultPeriod(today));
    for (const p of [report, getUnitProfitability("a", inputs, property, defaultPeriod(today))]) {
      expect(p.revenue).toMatchObject({ receivedRent: 0, collectedRent: 900, undatedRent: 900 });
    }
    const props = { report, period: report.period, preset: "12m" as const, setPreset: vi.fn(), locale: "en-GB" };
    const view = render(<ReturnReport scope="property" {...props} />);
    expect(screen.getByText("Of which paid without a known date").parentElement!.parentElement!)
      .toHaveTextContent(formatCurrency(900, "EUR", "en-GB").replace(/\s/g, " "));
    try {
      settings.locale = "fr";
      view.rerender(<ReturnReport scope="property" {...props} />);
      expect(screen.getByText("Paiements sur les loyers dus pendant la période")).toBeInTheDocument();
      expect(screen.getByText("Dont paiements sans date connue")).toBeInTheDocument();
    } finally {
      settings.locale = "en";
    }
  });

  it("attributes split receipts cumulatively across adjacent periods, not once per rounded receipt", () => {
    const lease = { id: "l", unitId: "a", propertyId: "p", primaryTenantId: "t", lifecycleStage: "active",
      startDate: december.start, endDate: december.end, monthlyRent: 900, monthlyCharges: 0, rentFormula: 1,
      dueDayOfMonth: 1, indexationEnabled: false } as Lease;
    const bill = generateLeaseReceivables(lease, { today: december.start, leadDays: 30,
      genId: () => "rent", currencyCode: "EUR" }).receivables.find(r => r.itemType === "rent")!;
    const inputs = { ...empty, leases: [lease], receivables: [bill],
      assignments: units.map(u => ({ leaseId: "l", unitId: u.id, rentShare: 450,
        startDate: december.start, endDate: december.end } as LeaseUnitAssignment)),
      receipts: [december.end, "2026-01-01"].map(id => ({ ...receipt, id, paymentDate: id, status: "matched" as const })),
      allocations: [december.end, "2026-01-01"].map(id => ({ cashReceiptId: id, receivableItemId: bill.id,
        allocatedAmount: 0.01, allocationType: "manual" } as ReceiptAllocation)) };
    const amounts = (win: typeof december) => units.map(u => getUnitProfitability(u.id, inputs, property, win).revenue.receivedRent);
    expect(amounts(december)).toEqual([0.01, 0]);
    expect(amounts(ytdPeriod(today))).toEqual([0, 0.01]);
    expect(amounts(defaultPeriod(today))).toEqual([0.01, 0.01]);
  });
});
