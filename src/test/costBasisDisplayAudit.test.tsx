import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CostEntryDialog } from "@/components/costs/CostEntryDialog";
import { CostPaymentDialog } from "@/components/costs/CostPaymentDialog";
import { getTranslation, type TranslationKey } from "@/i18n/translations";
import { formatCurrency } from "@/lib/formatters";
import type { CostEntry } from "@/types/costs";
import UnitDetail from "@/pages/UnitDetail";

const property = { id: "p", name: "Building", referenceCode: "P", address1: "Main Street", city: "Brussels",
  postalCode: "1000", countryCode: "BE", locale: "en-GB", currencyCode: "EUR", timeZone: "Europe/Brussels",
  milliemeBase: 10000, milliemeKeys: ["general"], isPartiallyOwned: true, status: "active" };
const unit = { id: "u", propertyId: "p", unitCode: "A", unitLabel: "Apartment", currentStatus: "vacant",
  milliemeShares: { general: 2500 }, unitType: "apartment", rentTiers: [], createdAt: "2025-01-01" };
const rule = { id: "r", name: "Current rule", propertyId: "p", method: "equal" };
const cost: CostEntry = { id: "c", label: "Lift service", categoryId: "cat", amount: 1000, propertyId: "p",
  unitId: null, startDate: "2025-02-01", endDate: null, frequency: "one-off", currencyCode: "EUR",
  allocationRuleId: "r", status: "active", recoveryType: "owner-only", description: "", notes: "", isTax: false,
  invoiceReference: "", vendorName: "", createdAt: "", updatedAt: "", ownerBasis: null };
const basis = { propertyId: "p", ruleId: "r", method: "millieme" as const, startDate: cost.startDate, invoiceCents: 100000,
  base: 1000, partial: true, ownedShares: 100, ownerCents: 10000, unitCents: { u: 2500, b: 7500 }, absolute: false };
const updateCostEntry = vi.fn();
const state = {
  properties: [property], units: [unit], leases: [], leaseUnitAssignments: [], tenants: [],
  costEntries: [cost], costAllocationResults: [{ id: "a", costEntryId: cost.id, propertyId: "p", unitId: "u",
    allocatedAmount: 1000, ownerBurdenAmount: 1000, recoverableAmount: 0, recoveryType: "owner-only" }],
  costCategories: [{ id: "cat", name: "Maintenance", nature: "charge", isActive: true }],
  allocationRules: [rule], allocationRuleUnitShares: [], updateCostEntry,
  getActiveLease: () => null, getTicketsByUnit: () => [], getCostEntriesByUnit: () => [],
  getAllocationResultsByUnit: () => state.costAllocationResults,
  getCostCategoryById: () => state.costCategories[0], getAllocationRuleById: () => rule,
};
vi.mock("@/context/AppContext", () => ({ useAppData: () => state }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({
  locale: "en", t: (key: TranslationKey) => getTranslation("en", key),
}) }));
vi.mock("@/context/PortfolioContext", () => ({ usePortfolio: () => ({ currentPortfolio: { id: "portfolio" } }) }));
vi.mock("@/context/OverrideContext", () => ({ useOverrideHistory: () => ({ addOverride: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/use-integrity-state", () => ({ useIntegrityState: () => state }));
vi.mock("@/hooks/use-cost-payments", () => ({ useCostPayments: () => ({ payments: [] }) }));
vi.mock("@/hooks/use-portfolio-write-access", () => ({ usePortfolioWriteAccess: () => false }));
vi.mock("@/hooks/use-business-now", () => ({ useBusinessNow: () => new Date("2026-11-05T12:00:00Z") }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/profitability/UnitProfitabilitySection", () => ({ UnitProfitabilitySection: () => null }));
vi.mock("@/components/leases/LeaseAddDialog", () => ({ LeaseAddDialog: () => null }));
vi.mock("@/components/maintenance/MaintenanceTicketDialog", () => ({ MaintenanceTicketDialog: () => null }));

const money = (n: number) => formatCurrency(n, "EUR", "en-GB").replace(/\s/g, " ");
it.each([false, true])("06/07 - explains only the saved ownership and residual in UnitDetail (absolute: %s)", async absolute => {
  const snapshot = absolute ? { ...basis, partial: false, absolute, ownedShares: 1000, ownerCents: 100000, unitCents: { u: 25000 } } : basis;
  const amount = snapshot.unitCents.u / 100;
  state.costEntries = [{ ...cost, ownerBasis: snapshot }];
  state.costAllocationResults = [{ ...state.costAllocationResults[0], allocatedAmount: amount, ownerBurdenAmount: amount }];
  try {
    render(<TooltipProvider><MemoryRouter initialEntries={["/units/u"]}>
      <Routes><Route path="/units/:id" element={<UnitDetail />} /></Routes>
    </MemoryRouter></TooltipProvider>);
    const row = screen.getByText(cost.label).closest("tr")!;
    expect(row).toHaveTextContent("Co-ownership share");
    const cell = within(row).getAllByRole("cell")[8];
    fireEvent.focus(within(cell).getByText(money(amount)));
    const tip = await screen.findByRole("tooltip");
    expect(tip).not.toHaveTextContent("2500 / 10000");
    expect(tip).not.toHaveTextContent("×");
    expect(tip).toHaveTextContent(/25(\.0+)?%/);
    if (absolute) {
      expect(tip).toHaveTextContent("Invoice share");
      expect(tip).toHaveTextContent("Property-Level" + money(750));
      expect(tip).not.toHaveTextContent("Owned share");
    } else {
      expect(tip).toHaveTextContent("Owned share100 / 1000");
      expect(tip).toHaveTextContent("Allocation base" + money(100));
      expect(tip).not.toHaveTextContent("Property-Level");
    }
  } finally {
    state.costEntries = [cost];
    state.costAllocationResults = [{ ...state.costAllocationResults[0], allocatedAmount: 1000, ownerBurdenAmount: 1000 }];
  }
});

it("only describes spreading the invoice when amortization is selected", () => {
  const description = getTranslation("en", "costRecognition.description");
  const view = render(<CostEntryDialog open editing={cost} onOpenChange={vi.fn()} />);
  expect(screen.queryByText(description)).toBeNull();
  view.rerender(<CostEntryDialog open editing={{ ...cost, recognitionMode: "amortized" }} onOpenChange={vi.fn()} />);
  expect(screen.getByText(description)).toBeVisible();
});

it("06 - requires confirmation of the proposed historical replacement before saving a note", () => {
  render(<CostEntryDialog open editing={cost} onOpenChange={vi.fn()} />);
  const save = screen.getByRole("button", { name: "Save Changes" });
  expect(save).toBeDisabled();
  expect(screen.getByText(money(1000) + " → " + money(250))).toBeVisible();
  const review = screen.getByRole("checkbox", { name: /replacing the unverified/ });
  fireEvent.click(review);
  expect(save).toBeEnabled();
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1200" } });
  expect(save).toBeDisabled();
  fireEvent.click(review);
  fireEvent.click(save);
  expect(updateCostEntry).toHaveBeenCalledWith(expect.objectContaining({ confirmReallocation: true, amount: 1200 }));
});

it("06 - shows the translated warning instead of allowing payment of an unresolved allocation", () => {
  render(<CostPaymentDialog entryId={cost.id} onClose={vi.fn()} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Review and save this cost's allocation before recording a payment.");
  expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument();
  expect(getTranslation("fr", "costs.unverifiedSplit")).toMatch(/Vérifiez et enregistrez/);
});
