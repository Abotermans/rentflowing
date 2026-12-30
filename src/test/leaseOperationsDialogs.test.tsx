import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { LeaseEditDialog } from "@/components/leases/LeaseEditDialog";
import { LeaseAddDialog } from "@/components/leases/LeaseAddDialog";
import { LeaseDocumentsDialog } from "@/components/leases/LeaseDocumentsDialog";
import { AmendmentDialog } from "@/components/amendments/AmendmentDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Lease } from "@/types";

const mock = vi.hoisted(() => ({
  t: (key: string) => key, toast: vi.fn(), rpc: vi.fn(), upload: vi.fn(), getUser: vi.fn(),
  from: vi.fn(), save: vi.fn(), add: vi.fn(), amend: vi.fn(),
}));
const lease = {
  id: "lease", propertyId: "property", unitId: "apartment", leaseReference: "L",
  primaryTenantId: "alice", billingTenantId: "alice", tenantIds: ["alice", "bob"], coTenantIds: ["bob"],
  lifecycleStage: "draft", startDate: "2099-01-01", endDate: "", signedDate: null, notes: "",
  monthlyRent: 1000, monthlyCharges: 0, dueDayOfMonth: 1, rentFormula: 1, pricingMode: "separated",
  noticePeriodText: "3 months", depositOrGuaranteeAmount: 1000,
} as Lease;
const unit = {
  id: lease.unitId, propertyId: lease.propertyId, unitType: "apartment", unitCode: "A",
  unitLabel: "Apartment", baseRent: 1000, baseCharges: 0, rentTiers: [],
};
const assignment = {
  unitId: lease.unitId, leaseId: lease.id, startDate: lease.startDate, endDate: null,
  rentShare: 1000, chargesShare: 0,
};
const state = {
  leases: [lease], leaseUnitAssignments: [assignment], units: [unit, { ...unit, id: "vacant", unitCode: "B" }],
  properties: [{ id: lease.propertyId, currencyCode: "EUR", timeZone: "UTC", name: "Test" }],
  tenants: ["alice", "bob"].map(id => ({ id, kind: "individual", firstName: id, lastName: "Tenant" })),
  getLeaseAssignments: () => [assignment], getLeaseAssignedUnits: () => [{ assignment, unit }],
  amendments: [], amendmentChanges: [], receivableItems: [],
  updateLeaseWithAssignmentsPersisted: mock.save, addLease: mock.add, addAmendment: mock.amend,
};
vi.mock("@/context/AppContext", () => ({ useAppData: () => state }));
vi.mock("@/hooks/use-integrity-state", () => ({ useIntegrityState: () => state }));
vi.mock("@/hooks/use-portfolio-write-access", () => ({ usePortfolioWriteAccess: () => true }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ t: mock.t, locale: "en-GB" }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mock.from, rpc: mock.rpc, auth: { getUser: mock.getUser }, storage: { from: () => ({ upload: mock.upload }) } },
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) =>
    <select value={value} onChange={e => onValueChange(e.target.value)}><option value="" />{children}</select>,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value }: { value: string }) => <option value={value}>{value}</option>,
  SelectTrigger: () => null, SelectValue: () => null, SelectSeparator: () => null,
}));
vi.mock("@/components/shared/DateInput", () => ({
  DateInput: (props: { value: string; onChange: (value: string) => void; "aria-label"?: string }) =>
    <input aria-label={props["aria-label"] ?? "Date"} value={props.value} onChange={e => props.onChange(e.target.value)} />,
}));
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
beforeEach(() => { vi.clearAllMocks(); });

it.each(["promote", "remove"])("saves the new billing tenant on %s", async action => {
  render(<LeaseEditDialog open lease={lease} onOpenChange={vi.fn()} />);
  if (action === "promote") fireEvent.click(button("leases.primaryTenant"));
  else fireEvent.click(within(screen.getByRole("row", { name: /alice/ })).getByRole("button"));
  fireEvent.click(button("action.save"));
  const coTenantIds = action === "promote" ? ["alice"] : [];
  await waitFor(() => expect(mock.save).toHaveBeenCalledWith(expect.objectContaining({
    primaryTenantId: "bob", billingTenantId: "bob", tenantIds: ["bob", ...coTenantIds], coTenantIds,
  }), [expect.objectContaining({ unitId: unit.id, endDate: null })]));
});

it.each(["add", "edit", "amend"] as const)("checks the raw deposit before %s", async action => {
  if (action === "add") {
    render(<LeaseAddDialog open prefillUnitId="vacant" prefillPropertyId={lease.propertyId} onOpenChange={vi.fn()} />);
    change(screen.getByPlaceholderText("e.g. BAIL-PAR-003"), "Another");
    change(screen.getAllByLabelText("Date")[0], "2199-01-01");
    fireEvent.click(button(/2 leases.wizard.tenantDetails/));
    change(screen.getByRole("combobox"), "bob");
    fireEvent.click(button(/3 leases.wizard.terms/));
    change(screen.getByPlaceholderText("1–28"), "1");
  } else if (action === "edit") {
    render(<LeaseEditDialog open lease={lease} onOpenChange={vi.fn()} />);
  } else {
    render(<TooltipProvider><AmendmentDialog open lease={lease} onOpenChange={vi.fn()} /></TooltipProvider>);
    change(screen.getByLabelText("amendments.effectiveDate"), "2099-06-01");
    change(screen.getByText(/amendments.titleField/).parentElement!.querySelector("input")!, "New deposit");
  }
  const input = screen.getByLabelText(action === "amend" ? "amendments.newDeposit" : "leases.deposit");
  const save = button(action === "add" ? "leases.add" : action === "edit" ? "action.save" : "amendments.saveDraft");
  const persist = action === "add" ? mock.add : action === "edit" ? mock.save : mock.amend;
  for (const invalid of ["-1", "1000.005"]) {
    change(input, invalid);
    expect(input).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(save);
    expect(persist).not.toHaveBeenCalled();
  }
  change(input, action === "amend" ? "0" : "1000,01");
  expect(input).not.toHaveAttribute("aria-invalid", "true");
  fireEvent.click(save);
  await waitFor(() => expect(persist).toHaveBeenCalledOnce());
  if (action === "amend") {
    expect(persist.mock.calls[0][1]).toContainEqual(expect.objectContaining({ fieldName: "depositAmount", newValue: 0 }));
  } else expect(persist.mock.calls[0][0].depositOrGuaranteeAmount).toBe(1000.01);
});

it.each(["upload", "change"])("blocks a late initial signature before %s reaches storage or SQL", async action => {
  mock.from.mockImplementation((table: string) => {
    const data = action === "change" && table === "lease_documents" ? [{
      id: "doc", lease_id: lease.id, document_type: "initial-contract", title: "Contract", status: "draft",
      document_date: "2098-12-01", original_filename: "test.pdf", updated_at: "2098-12-01",
    }] : [];
    const query = {
      select: () => query, eq: () => query, order: () => query, limit: () => query,
      then: (resolve: (value: unknown) => void) => resolve({ data, error: null }),
    };
    return query;
  });
  render(<TooltipProvider><LeaseDocumentsDialog open lease={lease} leaseId={lease.id} portfolioId="pid"
    todayISO="2099-01-02" onOpenChange={vi.fn()} /></TooltipProvider>);
  await waitFor(() => expect(button("documents.upload")).toBeEnabled());
  if (action === "upload") {
    fireEvent.click(button("documents.upload"));
    fireEvent.change(document.getElementById("doc-file")!, { target: { files: [
      new File(["test"], "test.pdf", { type: "application/pdf" }),
    ] } });
    change(screen.getByRole("combobox"), "initial-contract");
  }
  const selects = await screen.findAllByRole("combobox");
  change(selects[selects.length - 1], "signed");
  change(screen.getByLabelText("documents.signedDate"), "2099-01-02");
  fireEvent.click(button("documents.save"));
  expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "validation.dates.signedAfterStart" }));
  expect(mock.getUser).not.toHaveBeenCalled();
  expect(mock.upload).not.toHaveBeenCalled();
  expect(mock.rpc).not.toHaveBeenCalled();
});
