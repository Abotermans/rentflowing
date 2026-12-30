import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ addLease: vi.fn(), toast: vi.fn() }));
const property = { id: "property-1", name: "Test property", currencyCode: "EUR", timeZone: "Europe/Brussels" };
const unit = { id: "unit-1", propertyId: property.id, unitCode: "A01", unitLabel: "Apartment", unitType: "apartment", baseRent: 1000, baseCharges: 100 };
const tenant = { id: "tenant-1", kind: "individual", firstName: "Test", lastName: "Tenant" };
vi.mock("@/context/AppContext", () => ({
  useAppData: () => ({ properties: [property], units: [unit], tenants: [tenant], addLease: mock.addLease }),
}));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));
vi.mock("@/hooks/use-integrity-state", () => ({ useIntegrityState: () => ({}) }));
vi.mock("@/lib/integrity/leaseUnitAssignmentIntegrity", () => ({
  validateLeaseUnits: () => ({ allowed: true, blockers: [], warnings: [] }),
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children, disabled }: { value: string; onValueChange: (value: string) => void; children: ReactNode; disabled?: boolean }) => (
    <select value={value} onChange={e => onValueChange?.(e.target.value)} disabled={disabled}>
      <option value="" />{children}
    </select>
  ),
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectSeparator: () => null,
}));
vi.mock("@/components/shared/DateInput", () => ({
  DateInput: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input aria-label="Date" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import { LeaseAddDialog } from "@/components/leases/LeaseAddDialog";

describe("lease creation form persistence feedback", () => {
  beforeEach(() => { mock.addLease.mockReset(); mock.toast.mockReset(); });

  it("returns to the missing step and focuses the first invalid field after skipping ahead", async () => {
    render(<LeaseAddDialog open onOpenChange={vi.fn()} prefillPropertyId={property.id} prefillUnitId={unit.id} />);
    fireEvent.click(screen.getByRole("button", { name: /3 leases.wizard.terms/ }));
    fireEvent.click(screen.getByRole("button", { name: "leases.add" }));
    const ref = screen.getByRole("textbox", { name: /leases.leaseReference/ });
    await waitFor(() => expect(ref).toHaveFocus());
    expect(ref).toHaveAccessibleDescription("common.mandatoryField");
    fireEvent.change(ref, { target: { value: "QA-LEASE" } });
    expect(ref).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.change(screen.getAllByLabelText("Date")[0], { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: /3 leases.wizard.terms/ }));
    fireEvent.click(screen.getByRole("button", { name: "leases.add" }));
    expect(screen.getByRole("button", { name: /2 leases.wizard.tenantDetails/ })).toHaveAttribute("aria-current", "step");
    expect(mock.addLease).not.toHaveBeenCalled();
  });

  it("keeps structured save errors visible, preserves the draft, and allows retry", async () => {
    const close = vi.fn();
    mock.addLease.mockRejectedValueOnce({ code: "23502", message: "Required lease inventory is missing" });
    render(<LeaseAddDialog open onOpenChange={close} prefillPropertyId={property.id} prefillUnitId={unit.id} />);
    fireEvent.change(screen.getByPlaceholderText("e.g. BAIL-PAR-003"), { target: { value: "QA-LEASE" } });
    fireEvent.change(screen.getAllByLabelText("Date")[0], { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: /2 leases.wizard.tenantDetails/ }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: tenant.id } });
    fireEvent.click(screen.getByRole("button", { name: /3 leases.wizard.terms/ }));
    fireEvent.change(screen.getByPlaceholderText("1–28"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "leases.add" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Required lease inventory is missing"));
    expect(close).not.toHaveBeenCalled();
    expect(mock.addLease).toHaveBeenCalledWith(expect.objectContaining({ keys: [], leaseReference: "QA-LEASE" }), expect.anything());
    fireEvent.click(screen.getByRole("button", { name: /1 leases.wizard.leaseDetails/ }));
    expect(screen.getByPlaceholderText("e.g. BAIL-PAR-003")).toHaveValue("QA-LEASE");
    expect(screen.getAllByLabelText("Date")[0]).toHaveValue("2026-11-01");
    fireEvent.click(screen.getByRole("button", { name: /3 leases.wizard.terms/ }));
    mock.addLease.mockResolvedValueOnce({ id: "saved-lease" });
    fireEvent.click(screen.getByRole("button", { name: "leases.add" }));
    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    expect(mock.addLease).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
