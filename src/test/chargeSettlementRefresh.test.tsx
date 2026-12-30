import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { ChargesReconciliationSection } from "@/components/leases/ChargesReconciliationSection";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppProvider } from "@/context/AppContext";
import type { Lease } from "@/types";

const mock = vi.hoisted(() => ({ load: vi.fn(), rpc: vi.fn(), toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mock.rpc } }));
vi.mock("@/lib/repo", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/repo")>(), loadPortfolio: mock.load,
}));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ t: (key: string) => key, locale: "en", receivableLeadDays: 0 }),
}));
vi.mock("@/context/PortfolioContext", () => ({
  usePortfolio: () => ({ currentPortfolio: { id: "p", role: "owner" }, currentPortfolioId: "p", loading: false }),
}));
vi.mock("@/hooks/use-business-now", () => ({ useBusinessNow: () => new Date("2025-04-10T12:00:00Z") }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock("@/components/shared/DateInput", () => ({
  DateInput: ({ value }: { value: string }) => <input value={value} readOnly />,
}));

const lease = {
  id: "l", propertyId: "property", primaryTenantId: "t", billingTenantId: "t", unitId: "unit",
  tenantIds: ["t"], coTenantIds: [], leaseReference: "L", lifecycleStage: "ended",
  startDate: "2025-04-01", endDate: "2025-04-10", updatedAt: "lease-version",
} as Lease;

function snapshot(amount: number, version: string) {
  const scope = { propertyId: "property", unitId: "unit", currencyCode: "EUR" };
  return {
    properties: [{ id: "property", portfolioId: "p", currencyCode: "EUR" }],
    units: [{ id: "unit", propertyId: "property", unitCode: "U", unitType: "apartment" }],
    tenants: [{ id: "t", portfolioId: "p", status: "former" }], leases: [lease],
    leaseUnitAssignments: [{ id: "a", unitId: "unit", leaseId: "l", startDate: lease.startDate,
      endDate: lease.endDate, updatedAt: "assignment-version" }],
    receivableItems: [{ ...scope, id: "bill", leaseId: "l", tenantId: "t", itemType: "charges",
      expectedAmount: 100, allocatedAmount: 0, outstandingAmount: 100, status: "open", dueDate: "2025-04-20",
      periodMonth: "2025-04", cycleEndDate: lease.endDate, origin: "lease-schedule" }],
    costEntries: [{ ...scope, id: "invoice", label: "Heat", startDate: "2025-04-05", amount,
      frequency: "one-off", status: "active", recoveryType: "tenant-recoverable", updatedAt: version }],
    propertyOwners: [], propertyOwnerLinks: [], guarantees: [], amendments: [], amendmentChanges: [],
    cashReceipts: [], allocations: [], vendors: [], tickets: [], costCategories: [], allocationRules: [],
    allocationRuleUnitShares: [], costAllocationResults: [], chargesReconciliations: [],
  };
}

beforeEach(() => { vi.clearAllMocks(); });

it("explains overlapping concurrent periods and reloads without silently submitting twice", async () => {
  mock.load.mockResolvedValue(snapshot(120, "before"));
  mock.rpc.mockResolvedValueOnce({ error: {
    code: "23514", message: "This lease period overlaps an existing charges reconciliation",
  } });
  render(<MemoryRouter><AppProvider><TooltipProvider>
    <ChargesReconciliationSection lease={lease} currency="EUR" locale="en-US" />
  </TooltipProvider></AppProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "reconciliation.runButton" }));
  await screen.findByRole("radio", { name: /resolution.owe/ });
  fireEvent.click(screen.getByRole("button", { name: "reconciliation.confirm" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("reconciliation.concurrentOverlap");
  expect(screen.queryByRole("button", { name: "reconciliation.confirm" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "reconciliation.reload" }));
  await waitFor(() => expect(mock.load).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mock.rpc).toHaveBeenCalledTimes(1);
});

it.each([["57014", "timeout"], ["55P03", "busy"], ["23514", "unconfirmed"]])(
  "keeps the form and explains %s instead of treating every error as an overlap", async (code, key) => {
    mock.load.mockResolvedValue(snapshot(120, "before"));
    mock.rpc.mockResolvedValueOnce({ error: { code, message: "internal detail" } });
    render(<MemoryRouter><AppProvider><TooltipProvider>
      <ChargesReconciliationSection lease={lease} currency="EUR" locale="en-US" />
    </TooltipProvider></AppProvider></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "reconciliation.runButton" }));
    await screen.findByRole("radio", { name: /resolution.owe/ });
    fireEvent.click(screen.getByRole("button", { name: "reconciliation.confirm" }));
    await waitFor(() => expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({
      description: `reconciliation.${key}`,
    })));
    expect(screen.getByRole("button", { name: "reconciliation.confirm" })).toBeEnabled();
    expect(mock.rpc).toHaveBeenCalledOnce();
  },
);

it("sends the displayed versions and requires a second confirmation after the debit becomes a credit", async () => {
  mock.load.mockResolvedValueOnce(snapshot(120, "before")).mockResolvedValue(snapshot(80, "after"));
  mock.rpc.mockResolvedValueOnce({ error: { code: "40001", message: "Settlement inputs changed" } })
    .mockImplementationOnce(async (_name, { p_reconciliation, p_receivable }) => ({
      data: { reconciliation: { ...p_reconciliation, service_coverage: true }, receivable: p_receivable, credited_items: [] },
    }));
  render(<MemoryRouter><AppProvider><TooltipProvider>
    <ChargesReconciliationSection lease={lease} currency="EUR" locale="en-US" />
  </TooltipProvider></AppProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "reconciliation.runButton" }));
  expect(await screen.findByRole("radio", { name: /resolution.owe/ })).toBeChecked();
  const confirm = () => fireEvent.click(screen.getByRole("button", { name: "reconciliation.confirm" }));
  confirm();
  expect(await screen.findByRole("radio", { name: /resolution.carry/ })).toBeChecked();
  expect(mock.load).toHaveBeenCalledTimes(2);
  expect(mock.rpc).toHaveBeenCalledTimes(1);
  expect(mock.rpc).toHaveBeenCalledWith("client_create_charges_reconciliation", {
    p_reconciliation: expect.objectContaining({
      provisions_billed: 100, provisions_collected: 0, delta: -20, resolution: "owe",
      source_versions: expect.objectContaining({ lease: { l: "lease-version" }, assignments: { a: "assignment-version" },
        costs: { invoice: "before" }, allocations: {}, currency: "EUR" }),
    }),
    p_receivable: expect.objectContaining({ expected_amount: 20, allocated_amount: 0 }),
  });
  expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({
    variant: "destructive", description: "reconciliation.changed",
  }));
  confirm();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(mock.rpc).toHaveBeenLastCalledWith("client_create_charges_reconciliation", {
    p_reconciliation: expect.objectContaining({
      delta: 20, resolution: "carry-forward", source_versions: expect.objectContaining({ costs: { invoice: "after" } }),
    }),
    p_receivable: expect.objectContaining({ expected_amount: -20, allocated_amount: 0 }),
  });
});
