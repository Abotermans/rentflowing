import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { activateAmendmentWithSchedule } from "@/lib/repo";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), memberships: vi.fn(), create: vi.fn(), insert: vi.fn(),
  toast: vi.fn(), load: vi.fn(), activate: vi.fn<typeof activateAmendmentWithSchedule>(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mock.rpc, from: mock.from } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", email: "me@example.test" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock("@/lib/repo/portfolioCreation", () => ({ createPortfolioConfirmed: mock.create }));
vi.mock("@/lib/repo", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/repo")>(),
  loadPortfolio: mock.load,
  activateAmendmentWithSchedule: mock.activate,
}));

import { AppProvider, useAppData } from "@/context/AppContext";
import { SettingsProvider } from "@/context/SettingsContext";
import { PortfolioProvider, usePortfolio } from "@/context/PortfolioContext";
import { PortfolioSwitcher } from "@/components/layout/PortfolioSwitcher";
import AcceptInvite from "@/pages/auth/AcceptInvite";
import PortfolioSettings from "@/pages/PortfolioSettings";

function delayed<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function members(...ids: string[]) {
  return { data: ids.map(id => ({ role: "owner", portfolios: { id, name: id, default_currency: "EUR", default_locale: "en" } })) };
}

function snapshot(portfolioId: string) {
  const ids = [portfolioId + "1", portfolioId + "2"];
  return {
    properties: [{ id: portfolioId, portfolioId, currencyCode: "EUR" }],
    propertyOwners: [], propertyOwnerLinks: [], guarantees: [], cashReceipts: [], allocations: [],
    tickets: [], vendors: [], costCategories: [], costEntries: [], allocationRules: [],
    allocationRuleUnitShares: [], costAllocationResults: [], chargesReconciliations: [],
    units: ids.map(id => ({ id, unitType: "apartment", propertyId: portfolioId })),
    tenants: ids.map(id => ({ id, portfolioId, status: "active", updatedAt: "2023-01-01" })),
    leases: ids.map(id => ({
      id, leaseReference: id, propertyId: portfolioId, unitId: id,
      primaryTenantId: id, coTenantIds: [], tenantIds: [id], billingTenantId: id,
      lifecycleStage: "active", startDate: "2023-01-01", endDate: "2023-12-31",
      monthlyRent: 1200, monthlyCharges: 0, rentFormula: 1, dueDayOfMonth: 1, updatedAt: "2023-01-01",
    })),
    leaseUnitAssignments: ids.map(id => ({
      id, leaseId: id, unitId: id, startDate: "2023-01-01", endDate: "2023-12-31",
      rentShare: 1200, chargesShare: 0, updatedAt: "2023-01-01",
    })),
    amendments: ids.map(id => ({
      id, leaseId: id, amendmentNumber: 1, title: "Discount", reason: "Repairs",
      effectiveDate: "2023-06-01", signedDate: "2023-05-20", status: "draft", updatedAt: "2023-05-20",
    })),
    amendmentChanges: ids.map(id => ({
      id, amendmentId: id, fieldName: "unitRentShare", changeType: "set",
      oldValue: 1200, newValue: 1000, metadata: { unitId: id },
    })),
    receivableItems: ids.map(id => ({
      id, leaseId: id, tenantId: id, propertyId: portfolioId, unitId: id, origin: "lease-schedule", itemType: "rent",
      dueDate: "2023-11-01", periodMonth: "2023-11", expectedAmount: 1200, allocatedAmount: 0,
      outstandingAmount: 1200, status: "open", updatedAt: "2023-01-01",
    })),
  };
}

const Providers = ({ children }: { children: ReactNode }) => (
  <PortfolioProvider><SettingsProvider><AppProvider>{children}</AppProvider></SettingsProvider></PortfolioProvider>
);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem("currentPortfolioId:me", "A");
  mock.memberships.mockResolvedValue(members("A", "B"));
  mock.load.mockImplementation(async id => snapshot(id));
  mock.from.mockImplementation(table => {
    if (table === "portfolio_members") return { select: () => ({ eq: mock.memberships }) };
    if (table === "portfolio_invitations") return { select: () => ({ eq: () => ({ is: () => ({ order: () => ({ data: [] }) }) }) }) };
    if (table === "tenants") return { insert: mock.insert };
    throw new Error("Unexpected table " + table);
  });
  mock.insert.mockImplementation(row => ({ select: () => ({ data: [row] }) }));
});

function NextRecord() {
  const { currentPortfolioId } = usePortfolio();
  const { loading, addTenantPersisted } = useAppData();
  return <button disabled={loading} onClick={() => void addTenantPersisted({
    kind: "individual", firstName: "Test", lastName: "Tenant", email: "test@example.test",
    status: "applicant", phone: "", notes: "", dateOfBirth: null, identificationNumber: "", currentAddress: "",
    companyName: null, legalForm: null, registrationNumber: null, vatNumber: null,
    contactFirstName: null, contactLastName: null, contactRole: null,
  })}>Add to {currentPortfolioId}</button>;
}

describe("membership destinations", () => {
  it.each(["create", "accept"])("selects a newly accessible portfolio on %s before the next write", async flow => {
    const list = delayed<ReturnType<typeof members>>();
    mock.memberships.mockResolvedValueOnce(members("A")).mockReturnValueOnce(list.promise);
    mock.rpc.mockResolvedValueOnce({ data: [{
      id: "i", email: "me@example.test", expires_at: "2099-01-01", role: "owner", portfolio_id: "B", portfolio_name: "B",
    }] }).mockResolvedValueOnce({ data: "B" });
    render(<Providers><MemoryRouter initialEntries={[flow === "create" ? "/" : "/invite/token"]}>
      <Routes>
        <Route path="/" element={<><PortfolioSwitcher /><NextRecord /></>} />
        <Route path="/invite/:token" element={<AcceptInvite />} />
      </Routes>
    </MemoryRouter></Providers>);
    await waitFor(() => expect(mock.load).toHaveBeenCalledWith("A"));
    if (flow === "create") {
      fireEvent.click(screen.getByRole("button", { name: "Switch portfolio: A" }));
      fireEvent.click(await screen.findByRole("button", { name: "Create new portfolio" }));
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "B" } });
      fireEvent.click(screen.getByRole("button", { name: "Create" }));
    } else {
      fireEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
    }
    await waitFor(() => expect(mock.memberships).toHaveBeenCalledTimes(2));
    expect(localStorage.getItem("currentPortfolioId:me")).toBe("A");
    const target = flow === "create" ? mock.create.mock.calls[0][0].id : "B";
    await act(async () => list.resolve(members("A", target)));
    expect(localStorage.getItem("currentPortfolioId:me")).toBe(target);
    fireEvent.click(await screen.findByRole("button", { name: "Add to " + target }));
    expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({ portfolio_id: target }));
  });

  it("fails closed when the requested portfolio is absent from the refreshed list", async () => {
    const { result } = renderHook(usePortfolio, { wrapper: Providers });
    await waitFor(() => expect(result.current.currentPortfolioId).toBe("A"));
    await act(async () => { await expect(result.current.refresh("removed")).rejects.toThrow("membership"); });
    expect(result.current.currentPortfolio).toBeNull();
    expect(localStorage.getItem("currentPortfolioId:me")).toBe("A");
  });
});

function useData() {
  return { ...useAppData(), ...usePortfolio() };
}

function delayedActivations() {
  const gates = { A1: delayed<void>(), A2: delayed<void>() };
  mock.activate.mockImplementation(async (id, lease, assignments, amendments, removed, receivables, tenants) => {
    await gates[id as keyof typeof gates].promise;
    return {
      lease, assignments: assignments.map(row => row.item), amendments: amendments.map(row => row.item),
      tenants: tenants.map(row => row.item), removedReceivableIds: removed.map(row => row.id), receivables,
    };
  });
  return gates;
}

describe("amendment activation in the app provider", () => {
  it.each(["switch", "switch back", "failure"])("ignores an obsolete result after a %s", async scenario => {
    const { A1 } = delayedActivations();
    const { result } = renderHook(useData, { wrapper: Providers });
    await waitFor(() => expect(result.current.amendments[0]?.id).toBe("A1"));
    const activation = result.current.activateAmendment("A1");
    expect(mock.activate).toHaveBeenCalledOnce();
    act(() => result.current.switchPortfolio("B"));
    await waitFor(() => expect(result.current.amendments[0]?.id).toBe("B1"));
    if (scenario === "switch back") {
      act(() => result.current.switchPortfolio("A"));
      await waitFor(() => expect(result.current.amendments[0]?.id).toBe("A1"));
    }
    const before = result.current;
    await act(async () => {
      if (scenario === "failure") A1.reject(new Error("Old transaction failed"));
      else A1.resolve();
      await activation;
    });
    expect(mock.load).toHaveBeenCalledTimes(scenario === "switch back" ? 3 : 2);
    for (const key of ["leases", "leaseUnitAssignments", "tenants", "amendments", "receivableItems"] as const) {
      expect(result.current[key]).toEqual(before[key]);
    }
  });

  it("merges two lease activations that finish in reverse order", async () => {
    const { A1, A2 } = delayedActivations();
    const { result } = renderHook(useData, { wrapper: Providers });
    await waitFor(() => expect(result.current.amendments).toHaveLength(2));
    const first = result.current.activateAmendment("A1");
    const second = result.current.activateAmendment("A2");
    await act(async () => { A2.resolve(); expect(await second).toEqual({ ok: true }); });
    await act(async () => { A1.resolve(); expect(await first).toEqual({ ok: true }); });
    expect(result.current.amendments.map(a => a.status)).toEqual(["active", "active"]);
    for (const id of ["A1", "A2"]) {
      expect(result.current.leaseUnitAssignments).toContainEqual(expect.objectContaining({ leaseId: id, rentShare: 1000 }));
      expect(result.current.receivableItems).toContainEqual(expect.objectContaining({ leaseId: id, expectedAmount: 1000 }));
      expect(result.current.receivableItems.some(row => row.id === id)).toBe(false);
    }
  });
});

describe("deletion confirmation", () => {
  it("does not prompt for confirmation when the preflight reports retained loans in French", async () => {
    localStorage.setItem("app-locale", "fr");
    mock.rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: "loan_history" });
    render(<Providers><MemoryRouter><PortfolioSettings /></MemoryRouter></Providers>);
    fireEvent.click(await screen.findByRole("button", { name: "Supprimer le portefeuille" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(await dialog.findByText(/les emprunts actifs ou remboursés/)).toBeInTheDocument();
    expect(dialog.queryByRole("textbox")).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Supprimer le portefeuille" })).toBeDisabled();
    expect(mock.rpc).toHaveBeenCalledTimes(2);
  });

  it("checks eligibility on open, never deletes on cancel and rechecks before confirmation", async () => {
    mock.rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: "ready" })
      .mockResolvedValueOnce({ data: "ready" }).mockResolvedValueOnce({ data: "cost_history" });
    render(<Providers><MemoryRouter><PortfolioSettings /></MemoryRouter></Providers>);
    const open = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Delete portfolio" }));
      const dialog = within(await screen.findByRole("alertdialog"));
      const confirm = dialog.getByRole("button", { name: "Delete portfolio" });
      expect(confirm).toBeDisabled();
      fireEvent.change(await dialog.findByLabelText("Type portfolio name to confirm"), { target: { value: "A" } });
      return { dialog, confirm };
    };
    const first = await open();
    fireEvent.click(first.dialog.getByRole("button", { name: "Cancel" }));
    expect(mock.rpc).toHaveBeenLastCalledWith("portfolio_deletion", { p_portfolio: "A", p_confirm_name: null });
    const { dialog, confirm } = await open();
    fireEvent.click(confirm);
    expect(mock.rpc).toHaveBeenLastCalledWith("portfolio_deletion", { p_portfolio: "A", p_confirm_name: "A" });
    expect(await dialog.findByText(/preserve cost payments/)).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    expect(mock.memberships).toHaveBeenCalledTimes(1);
  });
});
