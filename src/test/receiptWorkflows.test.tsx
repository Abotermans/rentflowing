import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CashReceipt, ReceivableItem } from "@/types/receivables";
import type { Lease } from "@/types";
import type { CostEntry } from "@/types/costs";
import { autoAllocate } from "@/lib/reconciliation";
import { computeReconciliation } from "@/lib/chargesReconciliation";
import { AppProvider, useAppData } from "@/context/AppContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CashReceiptDialog } from "@/components/payments/CashReceiptDialog";
import { ChargesReconciliationSection } from "@/components/leases/ChargesReconciliationSection";
import Payments from "@/pages/Payments";

const repo = vi.hoisted(() => ({ loadPortfolio: vi.fn(), saveReceiptAllocations: vi.fn(), createChargesReconciliation: vi.fn() }));
vi.mock("@/lib/repo", () => ({ ...repo, newId: () => crypto.randomUUID() }));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ t: (key: string) => key, locale: "en", receivableLeadDays: 30 }),
}));
vi.mock("@/context/PortfolioContext", () => ({
  usePortfolio: () => ({ currentPortfolio: { id: "p", role: "editor" }, currentPortfolioId: "p", loading: false }),
}));
vi.mock("@/hooks/use-business-now", () => ({ useBusinessNow: () => new Date("2026-01-31T12:00:00Z") }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/shared/DateInput", () => ({
  DateInput: ({ value, onChange }: { value: string; onChange: (next: string) => void }) =>
    <input value={value} onChange={event => onChange(event.target.value)} />,
}));

const lease = {
  id: "lease", propertyId: "property", primaryTenantId: "tenant", billingTenantId: "tenant",
  tenantIds: ["tenant"], coTenantIds: [], unitId: "unit", leaseReference: "L-1",
  startDate: "2026-01-01", endDate: "2026-12-31", lifecycleStage: "active",
} as Lease;
const scoped = { tenantId: "tenant", leaseId: "lease", unitId: "unit", propertyId: "property", currencyCode: "EUR" };
const bill = (id: string, overrides: Partial<ReceivableItem> = {}): ReceivableItem => ({
  ...scoped, id, itemType: "charges", label: id, expectedAmount: 100, allocatedAmount: 0,
  outstandingAmount: 100, status: "open", priority: 20, dueDate: "2026-01-01", periodMonth: null,
  origin: "manual", notes: "", createdAt: "2026-01-01", updatedAt: "2026-01-01", ...overrides,
});
const cost = (id: string, startDate: string, amount: number) => ({
  id, propertyId: "property", unitId: "unit", startDate, endDate: startDate, amount, currencyCode: "EUR",
  label: id, frequency: "one-off", status: "active", recoveryType: "tenant-recoverable",
} as CostEntry);
const snapshot = (items: ReceivableItem[] = [], costs: CostEntry[] = [], receipts: CashReceipt[] = []) => ({
  properties: [{ id: "property", portfolioId: "p", currencyCode: "EUR" }], propertyOwners: [], propertyOwnerLinks: [],
  tenants: [{ id: "tenant", portfolioId: "p", firstName: "Jo", lastName: "Smith", status: "active" }],
  leases: [lease], units: [{ id: "unit", propertyId: "property", unitCode: "A", unitType: "apartment" }],
  leaseUnitAssignments: [{ id: "assignment", unitId: "unit", leaseId: lease.id, startDate: lease.startDate, endDate: lease.endDate }],
  receivableItems: items, cashReceipts: receipts, allocations: [], guarantees: [], amendments: [], amendmentChanges: [],
  vendors: [], tickets: [], costEntries: costs, costCategories: [], allocationRules: [],
  allocationRuleUnitShares: [], costAllocationResults: [], chargesReconciliations: [],
});
const payment = { ...scoped, id: "cash", status: "unmatched", sourceType: "manual", amountReceived: 200,
  unmatchedAmount: 200, paymentDate: "2026-02-01", updatedAt: "initial" } as CashReceipt;
const page = <MemoryRouter><AppProvider><Payments /></AppProvider></MemoryRouter>;
const button = (name: string) => screen.getByRole("button", { name });
const openReceipts = () => fireEvent.mouseDown(screen.getByRole("tab", { name: /payments.tab.cashReceipts/ }), { button: 0 });

beforeEach(() => {
  repo.loadPortfolio.mockReset().mockResolvedValue(snapshot());
  repo.saveReceiptAllocations.mockReset().mockImplementation(async (receipt, updates, allocations) =>
    ({ receipt, receivables: updates.map(({ item }) => item), allocations }));
  repo.createChargesReconciliation.mockReset().mockImplementation(async (reconciliation, receivable) =>
    ({ reconciliation, receivable, creditedItems: [] }));
});

describe("receipt submission and application", () => {
  it("keeps only portfolio-owned unlinked cash on load and reload, rejecting conflicting links", async () => {
    const orphan = { ...payment, tenantId: null, leaseId: null, propertyId: null, unitId: null };
    const receipts = [
      { ...orphan, id: "ours", portfolioId: "p" },
      { ...orphan, id: "unknown" },
      { ...orphan, id: "unlinked-foreign", portfolioId: "elsewhere" },
      { ...payment, id: "linked-foreign", portfolioId: "elsewhere" },
    ];
    repo.loadPortfolio.mockResolvedValueOnce(snapshot([], [], receipts))
      .mockResolvedValue(snapshot([], [], [...receipts, { ...orphan, id: "new", portfolioId: "p" }]));
    const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.cashReceipts.map(row => row.id)).toEqual(["ours"]);
    act(() => result.current.retryLoad());
    await waitFor(() => expect(result.current.cashReceipts.map(row => row.id)).toEqual(["ours", "new"]));
  });

  it("locks the Payments dialog immediately, keeps the receipt ID on failure and rotates it for an equal new payment", async () => {
    let fail: (err: Error) => void;
    repo.saveReceiptAllocations.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    render(page);
    const open = async () => {
      fireEvent.click(button("payments.recordCashReceipt"));
      const dialog = within(await screen.findByRole("dialog"));
      await dialog.findByText("payments.dialog.amountReceived (EUR) *", { exact: false });
      fireEvent.change(dialog.getByPlaceholderText("0.00"), { target: { value: "500" } });
      fireEvent.click(dialog.getByRole("switch"));
      return dialog.getByRole("button", { name: "payments.recordCashReceipt" });
    };
    const submit = await open();
    fireEvent.click(submit);
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(repo.saveReceiptAllocations).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("Lost response")));
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(await open());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [first, retry, second] = repo.saveReceiptAllocations.mock.calls.map(([row]) => row);
    expect(first).toMatchObject({ amountReceived: 500, unmatchedAmount: 500, portfolioId: "p" });
    expect(retry.id).toBe(first.id);
    expect(second.id).not.toBe(first.id);
    openReceipts();
    expect(screen.getAllByRole("button", { name: "payments.action.allocate" })).toHaveLength(2);
  });

  it("identifies only the active portfolio's unlinked receipt and allocates the refreshed row", async () => {
    const orphan = { ...payment, portfolioId: "p", leaseId: null, tenantId: null, propertyId: null,
      unitId: null, reference: "Find me", amountReceived: 100, unmatchedAmount: 100 };
    const rent = bill("Rent", { itemType: "rent" });
    repo.loadPortfolio.mockResolvedValue(snapshot([rent], [], [orphan,
      { ...orphan, id: "other", portfolioId: "outside", reference: "Other portfolio" }]));
    repo.saveReceiptAllocations.mockImplementationOnce(async receipt => ({
      receipt: { ...receipt, updatedAt: "identified" }, allocations: [], receivables: [],
    }));
    const scroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn();
    try {
      render(page);
      openReceipts();
      await screen.findByText("Find me");
      expect(screen.queryByText("Other portfolio")).toBeNull();
      fireEvent.click(button("payments.action.allocate"));
      const dialog = screen.getByRole("dialog");
      const picker = within(dialog).getAllByRole("combobox")[0];
      fireEvent.keyDown(picker, { key: "Enter" });
      fireEvent.click(await screen.findByRole("option", { name: /Jo Smith/ }));
      fireEvent.click(button("action.save"));
      await waitFor(() => expect(button("payments.dialog.autoAllocateBtn")).toBeEnabled());
      expect(screen.getByRole("dialog")).toBe(dialog);
      expect(within(dialog).getByText("payments.dialog.payerLinked")).toBeInTheDocument();
      expect(repo.loadPortfolio).toHaveBeenCalledTimes(1);
      expect(repo.saveReceiptAllocations).toHaveBeenCalledTimes(1);
      expect(repo.saveReceiptAllocations).toHaveBeenCalledWith(expect.objectContaining({
        id: "cash", tenantId: "tenant", amountReceived: 100,
      }), [], [], "p", "initial");
      fireEvent.click(button("payments.dialog.autoAllocateBtn"));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(repo.saveReceiptAllocations.mock.calls[1][0]).toMatchObject({ id: "cash", unmatchedAmount: 0 });
      expect(repo.saveReceiptAllocations.mock.calls[1][4]).toBe("identified");
      expect(screen.getByRole("tab", { name: /payments.tab.cashReceipts/ })).toHaveAttribute("aria-selected", "true");
    } finally {
      Element.prototype.scrollIntoView = scroll;
    }
  });

  it("reuses the receipt and allocation IDs after losing an auto-allocation response", async () => {
    repo.loadPortfolio.mockResolvedValue(snapshot([bill("first"), bill("second")]));
    repo.saveReceiptAllocations.mockRejectedValueOnce(new Error("Lost response"));
    const close = vi.fn();
    render(<AppProvider><CashReceiptDialog open prefillLeaseId="lease" onOpenChange={close} /></AppProvider>);
    await screen.findByText("payments.dialog.amountReceived (EUR) *", { exact: false });
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "200" } });
    const submit = button("payments.recordCashReceipt");
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeEnabled());
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    const [first, retry] = repo.saveReceiptAllocations.mock.calls;
    expect(first[2]).toHaveLength(2);
    expect(retry).toEqual(first);
  });

  it.each([0, 20])("pays the target first and uses normal priority with %i credit on arrears", async credit => {
    const amount = 200 - credit;
    const rows = [
      bill("future", { itemType: "rent", priority: 10, dueDate: "2099-02-01" }),
      bill("arrears", { dueDate: "2000-01-01", creditedAmount: credit, outstandingAmount: 100 - credit }),
      bill("target", { itemType: "rent", priority: 10, dueDate: "2000-02-01" }),
    ];
    repo.loadPortfolio.mockResolvedValue(snapshot(rows));
    const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const expected = autoAllocate({ ...payment, amountReceived: amount, unmatchedAmount: amount }, rows);
    await act(async () => result.current.quickPayReceivable({
      receivableItemId: "target", amountReceived: amount, paymentDate: "2026-02-01", sourceType: "manual",
    }));
    expect(result.current.allocations.map(row => [row.receivableItemId, row.allocationType, row.allocatedAmount]))
      .toEqual([["target", "manual", 100], ["arrears", "automatic", 100 - credit]]);
    expect(result.current.receivableItems.map(row => row.outstandingAmount))
      .toEqual(expected.updatedReceivables.map(row => row.outstandingAmount));
    expect(result.current.receivableItems[1]).toMatchObject({ creditedAmount: credit, allocatedAmount: 100 - credit, status: "paid" });
  });
});

describe("settlement preview", () => {
  const period = { start: "2026-01-01", end: "2026-01-31" };
  const costs = [cost("January", period.start, 120), cost("March", "2026-03-01", 80)];
  const rows = [bill("January"), bill("February", { dueDate: "2026-02-01" })];
  it("hydrates both sides of a partial credit, blocks deletion and only applies cash to the remaining balance", async () => {
    const january = bill("January", { status: "paid", allocatedAmount: 100, outstandingAmount: 0 });
    const february = bill("February", { dueDate: "2026-02-01", expectedAmount: 120, outstandingAmount: 120 });
    const cash = { ...payment, amountReceived: 20, unmatchedAmount: 20 };
    repo.loadPortfolio.mockResolvedValue(snapshot([january, february], [], [cash]));
    repo.createChargesReconciliation.mockImplementationOnce(async (reconciliation, receivable) => ({
      reconciliation, receivable: { ...receivable, creditedAmount: -100, outstandingAmount: 0, status: "paid" },
      creditedItems: [{ ...february, creditedAmount: 100, outstandingAmount: 20, status: "partially-paid" }],
    }));
    const { result } = renderHook(() => useAppData(), { wrapper: AppProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.applyChargesReconciliation({ leaseId: lease.id, window: period, resolution: "carry-forward" });
    });
    const saved = result.current.chargesReconciliations[0];
    expect(result.current.receivableItems.find(row => row.id === saved.receivableItemId))
      .toMatchObject({ creditedAmount: -100, outstandingAmount: 0, allocatedAmount: 0 });
    await expect(result.current.deleteChargesReconciliation(saved.id)).rejects.toThrow("reconciliation.deleteAllocated");
    expect(result.current.allocations).toEqual([]);
    await act(async () => result.current.allocateCashReceipt("cash", [{ receivableItemId: "February", amount: 20 }]));
    expect(result.current.receivableItems.find(row => row.id === "February"))
      .toMatchObject({ creditedAmount: 100, allocatedAmount: 20, outstandingAmount: 0, status: "paid" });
    expect(result.current.allocations.map(row => row.allocatedAmount)).toEqual([20]);
  });
  it.each([0, 40, 60, 100])("preserves arrears on a bill with %i collected", paid => {
    const provision = bill("January", { allocatedAmount: paid, outstandingAmount: 100 - paid });
    const result = computeReconciliation(lease, period, [provision, bill("void", { status: "cancelled" })], [], costs);
    expect(result).toMatchObject({ provisionsBilled: 100, provisionsCollected: paid, delta: -20 });
    expect(provision.outstandingAmount - result.delta).toBe(120 - paid);
  });

  const open = async () => {
    repo.loadPortfolio.mockResolvedValue(snapshot(rows, costs));
    render(<MemoryRouter><AppProvider><TooltipProvider>
      <ChargesReconciliationSection lease={lease} currency="EUR" locale="en-US" />
    </TooltipProvider></AppProvider></MemoryRouter>);
    fireEvent.click(button("reconciliation.runButton"));
    await waitFor(() => expect(screen.getByRole("radio", { name: /resolution.owe/ })).toBeChecked());
    return screen.getByDisplayValue(period.end);
  };
  it("refreshes an open preview on data load and always submits the visible resolution across sign changes", async () => {
    const end = await open();
    fireEvent.change(end, { target: { value: "2026-02-28" } });
    expect(screen.getByRole("radio", { name: /resolution.carry/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /resolution.refund/ }));
    fireEvent.change(end, { target: { value: "2026-03-31" } });
    expect(screen.getByRole("radio", { name: /resolution.none/ })).toBeChecked();
    fireEvent.click(button("reconciliation.confirm"));
    await waitFor(() => expect(repo.createChargesReconciliation).toHaveBeenCalledWith(
      expect.objectContaining({ delta: 0, resolution: "none" }), null, "p"));
  });
  it("preserves an explicit no-action decision when the balance changes", async () => {
    const end = await open();
    fireEvent.click(screen.getByRole("radio", { name: /resolution.none/ }));
    fireEvent.change(end, { target: { value: "2026-02-28" } });
    expect(screen.getByRole("radio", { name: /resolution.none/ })).toBeChecked();
    fireEvent.click(button("reconciliation.confirm"));
    await waitFor(() => expect(repo.createChargesReconciliation).toHaveBeenCalledWith(
      expect.objectContaining({ delta: 80, resolution: "none" }), null, "p"));
  });
});
