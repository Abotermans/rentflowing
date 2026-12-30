import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import UnitDetail from "@/pages/UnitDetail";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useAppData } from "@/context/AppContext";
import type { Lease } from "@/types";

const mock = vi.hoisted(() => ({ load: vi.fn(), close: vi.fn(), create: vi.fn(), toast: vi.fn() }));
vi.mock("@/context/PortfolioContext", () => ({
  usePortfolio: () => ({ currentPortfolioId: "pid", loading: false, currentPortfolio: { id: "pid", role: "editor" } }),
}));
vi.mock("@/context/SettingsContext", () => {
  const settings = { t: (key: string) => key, receivableLeadDays: 0, locale: "en-GB" };
  return { useSettings: () => settings };
});
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock("@/components/profitability/UnitProfitabilitySection", () => ({ UnitProfitabilitySection: () => null }));
vi.mock("@/context/OverrideContext", () => ({ useOverrideHistory: () => ({}) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/repo", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/repo")>(),
  loadPortfolio: mock.load, closeLeaseAtomically: mock.close, createLeaseWithSchedule: mock.create,
  loadLeaseReceivables: async () => [],
}));

const draft = {
  leaseReference: "Lease", propertyId: "property", unitId: "unit", primaryTenantId: "tenant",
  tenantIds: ["tenant"], coTenantIds: [], billingTenantId: "tenant", lifecycleStage: "ended",
  startDate: "2025-03-01", endDate: "2025-04-10", monthlyRent: 1000, monthlyCharges: 0,
  rentFormula: 1, dueDayOfMonth: 20, pricingMode: "separated",
} as Omit<Lease, "id" | "createdAt" | "updatedAt">;
const snapshot = {
  properties: [{ id: "property", portfolioId: "pid", name: "Home", currencyCode: "EUR", timeZone: "Europe/Brussels", locale: "en-GB" }],
  units: [{ id: "unit", propertyId: "property", unitType: "apartment", unitCode: "A", rentTiers: [], currentStatus: "occupied" }],
  tenants: [{ id: "tenant", portfolioId: "pid", firstName: "Alice", lastName: "Test", status: "active", updatedAt: "2025-01-01" }],
  leases: [], leaseUnitAssignments: [], propertyOwners: [], propertyOwnerLinks: [], guarantees: [],
  amendments: [], amendmentChanges: [], receivableItems: [], cashReceipts: [], allocations: [],
  tickets: [], vendors: [], costEntries: [], costCategories: [], allocationRules: [],
  allocationRuleUnitShares: [], costAllocationResults: [], chargesReconciliations: [],
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.load.mockResolvedValue(snapshot);
  mock.create.mockImplementation(async (lease, assignments, receivables) => ({ lease, assignments, receivables, tenants: [] }));
});
afterEach(() => vi.useRealTimers());

describe("03: closed onboarding", () => {
  it.each(["ended", "terminated"] as const)("separates service from inferred payment for an %s lease", async lifecycleStage => {
    const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const [day, historicalPaidBackfill, statuses] of [
      ["09", true, ["paid", "open"]],
      ["19", true, ["paid", "open"]],
      ["20", true, ["paid", "paid"]],
      ["19", false, ["overdue", "open"]],
    ] as const) {
      // 22:30 UTC is already the next business day at this property.
      vi.setSystemTime(new Date(`2025-04-${day}T22:30:00Z`));
      await act(async () => { await result.current.addLease({ ...draft, lifecycleStage }, { historicalPaidBackfill }); });
      const [lease, , bills] = mock.create.mock.calls.at(-1)!;
      expect(lease.lifecycleStage).toBe(lifecycleStage);
      expect(bills).toEqual(statuses.map((status, index) => expect.objectContaining({
        dueDate: index ? "2025-04-20" : "2025-03-20", cycleEndDate: index ? "2025-04-10" : "2025-03-31",
        status, expectedAmount: 1000, allocatedAmount: status === "paid" ? 1000 : 0,
        outstandingAmount: status === "paid" ? 0 : 1000,
      })));
      expect(result.current.cashReceipts).toEqual([]);
    }
  });

  it("refuses a closed import with no service end", async () => {
    const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await expect(result.current.addLease({ ...draft, endDate: "" })).rejects.toThrow("end date");
    expect(mock.create).not.toHaveBeenCalled();
  });
});

describe("13: Make vacant", () => {
  const current = {
    ...draft, id: "lease", lifecycleStage: "active" as const,
    startDate: "2025-01-01", endDate: "2099-12-31", moveInActualDate: "2025-01-10",
    createdAt: "2025-01-01", updatedAt: "2025-01-11",
  };
  beforeEach(() => {
    mock.load.mockResolvedValue({
      ...snapshot, leases: [current],
      leaseUnitAssignments: [{ id: "assignment", leaseId: current.id, unitId: "unit",
        startDate: current.startDate, endDate: current.endDate, rentShare: 1000, chargesShare: 0 }],
    });
    mock.close.mockImplementation(async lease => ({ lease, tenants: [], units: [], assignments: [], amendments: [] }));
  });

  it("uses the saved arrival and version even if a caller changes the draft", async () => {
    const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await expect(result.current.confirmMoveOut({ ...current, moveOutActualDate: "2025-01-05", moveInActualDate: null }))
        .rejects.toThrow("validation.dates.moveOutBeforeMoveIn");
      await expect(result.current.finalizeLeasePersisted({ ...current, lifecycleStage: "terminated", endDate: "2025-01-05" }))
        .rejects.toThrow("validation.dates.moveOutBeforeMoveIn");
      await expect(result.current.confirmMoveOut({ ...current, updatedAt: "2025-01-01", moveOutActualDate: "2025-01-11" }))
        .rejects.toThrow("Lease changed");
    });
    expect(mock.close).not.toHaveBeenCalled();
    expect(result.current.getActiveLease("unit")?.id).toBe(current.id);
  });

  it("keeps the unit dialog open for correction and accepts a same-day departure", async () => {
    render(<MemoryRouter initialEntries={["/unit"]}>
      <TooltipProvider><AppProvider><Routes><Route path="/:id" element={<UnitDetail />} /></Routes></AppProvider></TooltipProvider>
    </MemoryRouter>);
    const name = "occupancy.makeVacantAction";
    fireEvent.click(await screen.findByRole("button", { name }));
    const dialog = within(screen.getByRole("dialog"));
    const date = dialog.getByRole("textbox");
    fireEvent.change(date, { target: { value: "05/01/2025" } });
    expect(dialog.getByRole("alert")).toHaveTextContent("validation.dates.moveOutBeforeMoveIn");
    expect(dialog.getByRole("button", { name })).toBeDisabled();
    expect(mock.close).not.toHaveBeenCalled();
    fireEvent.change(date, { target: { value: "10/01/2025" } });
    fireEvent.click(dialog.getByRole("button", { name }));
    await waitFor(() => expect(mock.close).toHaveBeenCalledOnce());
    expect(mock.close.mock.calls[0][0]).toMatchObject({ id: current.id, moveOutActualDate: "2025-01-10" });
  });
});
