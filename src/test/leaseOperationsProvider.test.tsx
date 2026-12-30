import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { AppProvider, useAppData } from "@/context/AppContext";
import LeaseDetail from "@/pages/LeaseDetail";
import Dashboard from "@/pages/Dashboard";
import { useIntegrityState } from "@/hooks/use-integrity-state";
import { canChangeLeaseStatus } from "@/lib/integrity/leaseIntegrity";
import UnitDetail from "@/pages/UnitDetail";
import { TooltipProvider } from "@/components/ui/tooltip";
import { calendarDateISO } from "@/lib/calendarToday";

const mock = vi.hoisted(() => ({ load: vi.fn(), edit: vi.fn(), metadata: vi.fn(), close: vi.fn(), toast: vi.fn() }));
const portfolio = vi.hoisted(() => ({ id: "pid", role: "editor", show_occupancy_operations: true }));
vi.mock("@/components/dashboard/DashboardOverview", () => ({ DashboardOverview: () => null }));
vi.mock("@/components/profitability/UnitProfitabilitySection", () => ({ UnitProfitabilitySection: () => null }));
vi.mock("@/context/PortfolioContext", () => ({
  usePortfolio: () => ({
    currentPortfolioId: "pid", loading: false,
    currentPortfolio: portfolio,
  }),
}));
vi.mock("@/context/SettingsContext", () => {
  const settings = { t: (key: string) => key, receivableLeadDays: 30, locale: "en-GB" };
  return { useSettings: () => settings };
});
vi.mock("@/context/OverrideContext", () => ({ useOverrideHistory: () => ({}) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: [] }) }) }) },
}));
vi.mock("@/lib/repo", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/repo")>(),
  loadPortfolio: mock.load, saveLeaseWithAssignments: mock.edit, saveLeaseWithTenantStatuses: mock.metadata,
  closeLeaseAtomically: mock.close, loadLeaseReceivables: async () => [],
}));

const today = calendarDateISO(new Date(), "UTC");
const lease = {
  id: "lease", leaseReference: "Example", propertyId: "property", unitId: "a", primaryTenantId: "alice",
  billingTenantId: "alice", tenantIds: ["alice"], coTenantIds: [], lifecycleStage: "active",
  startDate: today, endDate: "", updatedAt: today, monthlyRent: 1000, monthlyCharges: 0, dueDayOfMonth: 1,
  pricingMode: "separated", rentFormula: 1, noticePeriodText: "3 months", noticeGiven: false,
  moveInChecklist: { keysHandedOver: true }, moveOutChecklist: { keysReturned: true }, notes: "",
};
const assignment = {
  id: "current", leaseId: lease.id, unitId: "a", startDate: today, endDate: null,
  rentShare: 1000, chargesShare: 0, updatedAt: today,
};
const snapshot = {
  leases: [lease], leaseUnitAssignments: [assignment],
  tenants: [{ id: "alice", portfolioId: "pid", firstName: "Alice", lastName: "Test", status: "active", updatedAt: today }],
  properties: [{ id: "property", portfolioId: "pid", name: "Home", currencyCode: "EUR", timeZone: "UTC", locale: "en-GB" }],
  units: ["a", "b"].map(id => ({
    id, propertyId: "property", unitCode: id, unitLabel: id, unitType: "apartment",
    currentStatus: id === "a" ? "occupied" : "vacant", rentTiers: [],
  })),
  propertyOwners: [], propertyOwnerLinks: [], guarantees: [], amendments: [], amendmentChanges: [],
  receivableItems: [], cashReceipts: [], allocations: [], tickets: [], vendors: [], costCategories: [],
  costEntries: [], allocationRules: [], allocationRuleUnitShares: [], costAllocationResults: [], chargesReconciliations: [],
};
beforeEach(() => {
  vi.clearAllMocks();
  portfolio.role = "editor";
  portfolio.show_occupancy_operations = true;
  mock.edit.mockImplementation(async (lease, _tenants, _prior, assignments) => ({
    lease, assignments, receivables: [], tenants: [], removedReceivableIds: [],
  }));
  mock.metadata.mockImplementation(async lease => ({ lease, tenants: [] }));
});

it("sends the full expected snapshot but no synthetic one-day draft assignment", async () => {
  const draft = { ...lease, lifecycleStage: "draft", startDate: "2099-01-01" };
  const history = { ...assignment, id: "history", startDate: "2020-01-01", endDate: "2020-12-31" };
  const current = { ...assignment, startDate: draft.startDate };
  mock.load.mockResolvedValue({ ...snapshot, leases: [draft], leaseUnitAssignments: [current, history] });
  const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => result.current.updateLeaseWithAssignmentsPersisted(
    { ...result.current.leases[0], unitId: "b" }, [{ ...current, unitId: "b" }],
  ));
  const [, , expected, proposed] = mock.edit.mock.calls[0];
  expect(expected).toEqual([current, history]);
  expect(proposed).toEqual([expect.objectContaining({ unitId: "b", startDate: draft.startDate, endDate: null }), history]);
  expect(result.current.leaseUnitAssignments).toEqual(proposed);
});

function showLease(patch = {}) {
  mock.load.mockResolvedValue({ ...snapshot, leases: [{ ...lease, ...patch }] });
  render(<MemoryRouter initialEntries={["/lease"]}>
    <TooltipProvider><AppProvider><Routes><Route path="/:id" element={<LeaseDetail />} /></Routes></AppProvider></TooltipProvider>
  </MemoryRouter>);
}

it("keeps a legacy future release visible as a partial deposit", async () => {
  mock.load.mockResolvedValue({ ...snapshot, guarantees: [{
    id: "g", leaseId: lease.id, expectedAmount: 1200, receivedAmount: 400,
    releaseDate: "2099-01-31", status: "released",
  }] });
  const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.getGuaranteeByLease(lease.id)).toMatchObject({
    status: "incomplete", releaseDate: "2099-01-31",
  });
  expect(result.current.guarantees[0].status).toBe("incomplete");
});

it("keeps the ending warning until the property's local release day", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2027-01-30T22:59:59Z"));
    mock.load.mockResolvedValue({ ...snapshot,
      properties: [{ ...snapshot.properties[0], timeZone: "Europe/Brussels" }],
      guarantees: [{ id: "g", leaseId: lease.id, expectedAmount: 1200, receivedAmount: 400,
        status: "released", releaseDate: "2027-01-31" }],
    });
    const { result } = renderHook(() => useIntegrityState(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.guarantees[0]?.status).toBe("incomplete"));
    const warning = () => canChangeLeaseStatus(lease.id, "ended", result.current)
      .warnings.some(w => w.code === "LEASE_UNRESOLVED_GUARANTEES");
    expect(warning()).toBe(true);
    for (const now of ["2027-01-30T23:00:00Z", "2027-02-01T00:00:00Z"]) {
      vi.setSystemTime(new Date(now));
      fireEvent.focus(window);
      expect(result.current.guarantees[0].status).toBe("released");
      expect(warning()).toBe(false);
    }
  } finally {
    vi.useRealTimers();
  }
});

it("refuses a future release in the guarantee dialog even after editing the receipt date", async () => {
  showLease({ depositOrGuaranteeAmount: 1200 });
  fireEvent.click(await screen.findByRole("button", { name: "detail.addGuarantee" }));
  const dialog = within(screen.getByRole("dialog"));
  const release = dialog.getByLabelText("detail.releaseDate");
  fireEvent.change(release, { target: { value: "31/01/2099" } });
  fireEvent.change(dialog.getByLabelText("detail.receivedDate"), { target: { value: "01/01/2020" } });
  expect(release).toHaveAccessibleDescription("validation.dates.futureRelease");
  fireEvent.click(dialog.getByRole("button", { name: "leaseDialog.saveGuarantee" }));
  expect(release).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(release, { target: { value: "01/02/2020" } });
  expect(release).not.toHaveAttribute("aria-invalid", "true");
});

it("opens pending returns on an ended lease and completes one without losing notes", async () => {
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  showLease({ moveOutActualDate: today, lifecycleStage: "ended", endDate: today,
    returnStatus: "pending", returnNotes: "Keys received" });
  fireEvent.click(await screen.findByRole("button", { name: "leaseDialog.returnStatus" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("textbox")).toHaveValue("Keys received");
  fireEvent.keyDown(dialog.getByRole("combobox"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "status.completed" }));
  fireEvent.click(dialog.getByRole("button", { name: "action.save" }));
  await waitFor(() => expect(mock.metadata).toHaveBeenCalledOnce());
  expect(mock.metadata.mock.calls[0][0]).toMatchObject({ returnStatus: "completed", returnNotes: "Keys received" });
  mock.load.mockResolvedValue({ ...snapshot, leases: [
    mock.metadata.mock.calls[0][0],
    { ...lease, id: "other", lifecycleStage: "ended", returnStatus: "in-review", leaseReference: "Other pending" },
  ] });
  const dashboard = render(<MemoryRouter><TooltipProvider><AppProvider><Dashboard /></AppProvider></TooltipProvider></MemoryRouter>);
  const other = await within(dashboard.container).findByRole("link", { name: "Other pending" });
  expect(other.closest("table")).not.toHaveTextContent("Example");
});

it.each([["viewer", true], ["editor", false]] as const)("hides return editing for role %s with occupancy=%s", async (role, enabled) => {
  portfolio.role = role;
  portfolio.show_occupancy_operations = enabled;
  showLease({ lifecycleStage: "ended", endDate: today, returnStatus: "pending" });
  await screen.findAllByText("Example");
  expect(screen.queryByRole("button", { name: "leaseDialog.returnStatus" })).not.toBeInTheDocument();
  expect(screen.queryByText("table.returnStatus") !== null).toBe(enabled);
});

it("cancels notice on an open-ended lease without retaining the temporary end", async () => {
  showLease();
  fireEvent.click(await screen.findByRole("button", { name: "detail.registerNotice" }));
  fireEvent.click(screen.getByRole("button", { name: "leaseDialog.saveNotice" }));
  await waitFor(() => expect(mock.edit).toHaveBeenCalledOnce());
  expect(mock.edit.mock.calls[0][0]).toMatchObject({ noticeGiven: true, preNoticeOpenEnded: true, preNoticeEndDate: null });
  expect(mock.edit.mock.calls[0][0].endDate).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "lease.cancelNotice" }));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "lease.cancelNotice" }));
  await waitFor(() => expect(mock.edit).toHaveBeenCalledTimes(2));
  expect(mock.edit.mock.calls[1][0]).toMatchObject({ endDate: "", noticeGiven: false, preNoticeOpenEnded: null });
  expect(mock.edit.mock.calls[1][3][0].endDate).toBeNull();
});

it("keeps a legacy end when the original notice snapshot is unknown", async () => {
  showLease({ noticeGiven: true, endDate: "2099-02-01", preNoticeEndDate: null, preNoticeOpenEnded: null });
  fireEvent.click(await screen.findByRole("button", { name: "lease.cancelNotice" }));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "lease.cancelNotice" }));
  await waitFor(() => expect(mock.edit).toHaveBeenCalledOnce());
  expect(mock.edit.mock.calls[0][0].endDate).toBe("2099-02-01");
});

it("unchecks completed move-in and move-out items using the appropriate transactions", async () => {
  showLease({ moveInScheduledDate: today, moveInActualDate: today, moveOutScheduledDate: today, moveOutActualDate: today });
  fireEvent.click(await screen.findByRole("checkbox", { name: "checklist.moveIn.keysHandedOver" }));
  await waitFor(() => expect(mock.metadata).toHaveBeenCalledOnce());
  expect(mock.metadata.mock.calls[0][0]).toMatchObject({ moveInActualDate: null, moveInChecklist: { keysHandedOver: false } });
  fireEvent.click(screen.getByRole("checkbox", { name: "checklist.moveOut.keysReturned" }));
  await waitFor(() => expect(mock.edit).toHaveBeenCalledOnce());
  expect(mock.edit.mock.calls[0][0]).toMatchObject({ moveOutActualDate: null, moveOutChecklist: { keysReturned: false } });
});

it("does not undo the recorded departure or touch final billing on a closed checklist edit", async () => {
  showLease({ lifecycleStage: "ended", endDate: today, moveOutActualDate: today, moveOutScheduledDate: today });
  fireEvent.click(await screen.findByRole("checkbox", { name: "checklist.moveOut.keysReturned" }));
  await waitFor(() => expect(mock.metadata).toHaveBeenCalledOnce());
  expect(mock.metadata.mock.calls[0][0]).toMatchObject({ moveOutActualDate: today, moveOutChecklist: { keysReturned: false } });
  expect(mock.metadata.mock.calls[0][6]).toBe(true);
  expect(mock.edit).not.toHaveBeenCalled();
});

it("does not confirm a later arrival after departure", async () => {
  showLease({ moveInScheduledDate: today, moveOutActualDate: today, moveOutScheduledDate: today });
  const buttons = await screen.findAllByRole("button", { name: "lease.recordMoveIn" });
  fireEvent.click(buttons[0]);
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("detail.actual"), { target: { value: "15/01/2099" } });
  expect(dialog.getByText("validation.dates.moveOutBeforeMoveIn")).toBeVisible();
  expect(dialog.getByRole("button", { name: "leaseDialog.confirmMoveIn" })).toBeDisabled();
  expect(mock.metadata).not.toHaveBeenCalled();
});

it("shows the open deposit in the actual end confirmation", async () => {
  mock.load.mockResolvedValue({ ...snapshot, guarantees: [{
    id: "g", leaseId: lease.id, type: "cash-deposit", expectedAmount: 1200, receivedAmount: 400,
    releaseDate: "2099-01-31", status: "released",
  }] });
  render(<MemoryRouter initialEntries={["/lease"]}>
    <TooltipProvider><AppProvider><Routes><Route path="/:id" element={<LeaseDetail />} /></Routes></AppProvider></TooltipProvider>
  </MemoryRouter>);
  fireEvent.keyDown(await screen.findByRole("button", { name: "units.moreActions" }), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "detail.markEnded" }));
  expect(within(screen.getByRole("dialog")).getByText("lease.closure.shortfall")).toBeVisible();
});

it("requests a single closure without changing non-closure terms when making a unit vacant", async () => {
  const current = { ...lease, moveOutScheduledDate: null, moveOutActualDate: null, returnStatus: null };
  mock.load.mockResolvedValue({ ...snapshot, leases: [current], receivableItems: [{
    id: "advance", leaseId: lease.id, itemType: "rent", origin: "lease-schedule", dueDate: today, status: "open",
    cycleEndDate: "2099-03-31", expectedAmount: 3000, outstandingAmount: 3000, currencyCode: "EUR", allocatedAmount: 0,
  }] });
  mock.close.mockImplementation(async lease => ({ lease, tenants: [], units: [], assignments: [], amendments: [] }));
  render(<MemoryRouter initialEntries={["/a"]}>
    <TooltipProvider><AppProvider><Routes><Route path="/:id" element={<UnitDetail />} /></Routes></AppProvider></TooltipProvider>
  </MemoryRouter>);
  const name = "occupancy.makeVacantAction";
  fireEvent.click(await screen.findByRole("button", { name }));
  expect(within(screen.getByRole("dialog")).getByText("lease.closure.crossingCycleWarning")).toBeVisible();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
  await waitFor(() => expect(mock.close).toHaveBeenCalledOnce());
  expect(mock.close).toHaveBeenCalledWith(
    { ...current, lifecycleStage: "ended", endDate: today, moveOutActualDate: today },
    "pid", lease.updatedAt, today, true, null, null,
  );
  expect(mock.edit).not.toHaveBeenCalled();
  expect(mock.metadata).not.toHaveBeenCalled();
});
