import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AmendmentDialog } from "@/components/amendments/AmendmentDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Lease } from "@/types";
import type { LeaseAmendment } from "@/types/amendments";

const lease = {
  id: "original", propertyId: "building", lifecycleStage: "ended", coTenantIds: [],
  startDate: "2026-10-01", endDate: "2026-10-31", noticePeriodText: "", rentFormula: 1,
} as Lease;
const draft = {
  id: "draft", leaseId: lease.id, status: "draft", title: "New units", reason: "", notes: "",
  effectiveDate: "2026-12-20", amendmentNumber: 1,
} as LeaseAmendment;
const units = ["A02", "EXP"].map(id => ({
  baseCharges: id === "A02" ? 75 : null, baseRent: 850, rentTiers: id === "A02" ? [{ durationMonths: 6, monthlyRent: 725 }] : [],
  id, unitCode: id, unitLabel: "Apartment", propertyId: lease.propertyId, unitType: "apartment",
}));
const changes = units.map(unit => ({
  amendmentId: draft.id, fieldName: "unitAssignments", changeType: "add",
  newValue: { rentShare: 100, chargesShare: 0 }, metadata: { unitId: unit.id, endDate: lease.endDate },
}));
const otherLeases = units.map((unit, i) => ({
  ...lease, id: "other-" + i, leaseReference: "OTHER-" + i, lifecycleStage: "active",
  unitId: unit.id, startDate: "2026-11-01", endDate: i === 0 ? "2027-10-31" : "2026-12-31",
}));
const state = {
  properties: [{ id: lease.propertyId, currencyCode: "EUR" }], units, tenants: [],
  leases: [lease, ...otherLeases], amendments: [draft], amendmentChanges: changes,
  leaseUnitAssignments: otherLeases.map(({ id, unitId, startDate, endDate }) => ({ leaseId: id, unitId, startDate, endDate })),
  receivableItems: [], addAmendment: vi.fn(), getLeaseAssignedUnits: vi.fn(() => []), getAmendmentChanges: () => changes,
};

vi.mock("@/context/AppContext", () => ({ useAppData: () => state }));
vi.mock("@/hooks/use-integrity-state", () => ({ useIntegrityState: () => state }));
vi.mock("@/hooks/use-portfolio-write-access", () => ({ usePortfolioWriteAccess: () => true }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ t: (key: string) => key }) }));

it("clears each stale end-date error while keeping both real lease overlaps", () => {
  render(<TooltipProvider><AmendmentDialog open onOpenChange={vi.fn()} lease={lease} existing={draft} /></TooltipProvider>);
  const [first, second] = screen.getAllByDisplayValue("31/10/2026");
  const errors = () => screen.queryAllByText(/Added unit end date must be on or after/);
  expect(errors()).toHaveLength(2);
  fireEvent.change(first, { target: { value: "31/12/2026" } });
  expect(errors()).toHaveLength(1);
  fireEvent.change(second, { target: { value: "31/01/2027" } });
  expect(errors()).toHaveLength(0);
  for (const [field, conflict] of [[first, /A02.*OTHER-0/], [second, /EXP.*OTHER-1/]] as const) {
    expect(field.closest("tr")?.nextElementSibling).toContainElement(screen.getByText(conflict));
    expect(field).toHaveAccessibleDescription(conflict);
  }
  expect(screen.getByLabelText("amendments.effectiveDate")).toHaveAccessibleDescription(/amendments.gapWarning/);
  const signed = screen.getByLabelText("amendments.signedDate");
  fireEvent.change(signed, { target: { value: "25/12/2026" } });
  expect(signed).toHaveAccessibleDescription(/Signed date must be on or before/);
  fireEvent.change(signed, { target: { value: "19/12/2026" } });
  expect(signed).not.toHaveAttribute("aria-invalid", "true");
});

function addUnit(months: number, code: string, pricingMode?: Lease["pricingMode"]) {
  render(<TooltipProvider><AmendmentDialog open onOpenChange={vi.fn()} lease={{ ...lease, rentFormula: months, pricingMode }} /></TooltipProvider>);
  fireEvent.click(screen.getByRole("button", { name: /amendments.addUnit/ }));
  fireEvent.click(screen.getByRole("button", { name: new RegExp(code) }));
  const row = screen.getByRole("row", { name: new RegExp(code) });
  return within(row).getAllByRole("spinbutton")[0];
}

it.each([[1, 850], [6, 725]])("prefills the monthly rate for the selected %i-month formula", (months, amount) => {
  const rent = addUnit(months, "A02");
  expect(rent).toHaveValue(amount);
  fireEvent.change(rent, { target: { value: "700" } });
  fireEvent.change(screen.getByLabelText("amendments.effectiveDate"), { target: { value: "01/10/2026" } });
  expect(rent).toHaveValue(700);
});

it("requires a manual amount for a missing tier and accepts explicit zero", () => {
  const rent = addUnit(6, "EXP");
  expect(rent).toHaveValue(null);
  expect(rent).toHaveAccessibleDescription("amendments.missingUnitRent");
  fireEvent.change(rent, { target: { value: "0" } });
  expect(rent).toHaveValue(0);
  expect(screen.queryByText("amendments.missingUnitRent")).not.toBeInTheDocument();
});

it.each(["separated", "flat-charges", "all-inclusive"] as const)("saves the correct charges for %s", async pricingMode => {
  state.addAmendment.mockClear();
  const rent = addUnit(6, "A02", pricingMode);
  const fields = within(rent.closest("tr")!).getAllByRole("spinbutton");
  const inclusive = pricingMode === "all-inclusive";
  expect(fields).toHaveLength(inclusive ? 1 : 2);
  if (!inclusive) expect(fields[1]).toHaveValue(75);
  const effective = screen.getByLabelText("amendments.effectiveDate");
  fireEvent.change(effective, { target: { value: "01/10/2026" } });
  expect(state.getLeaseAssignedUnits).toHaveBeenCalledWith(lease.id, { activeOnly: true, onDate: "2026-10-01" });
  const title = screen.getByText("amendments.titleField", { exact: false }).parentElement!.querySelector("input")!;
  fireEvent.change(title, { target: { value: "Rent with charges" } });
  fireEvent.click(screen.getByRole("button", { name: "amendments.saveDraft" }));
  expect(state.addAmendment).toHaveBeenCalledWith(expect.anything(), expect.arrayContaining([
    expect.objectContaining({ fieldName: "unitAssignments", newValue: { rentShare: 725, chargesShare: inclusive ? 0 : 75 } }),
  ]));
});

it("defaults missing charges to zero and preserves a manual override", () => {
  const rent = addUnit(1, "EXP");
  const charges = within(rent.closest("tr")!).getAllByRole("spinbutton")[1];
  expect(charges).toHaveValue(0);
  fireEvent.change(charges, { target: { value: "42" } });
  fireEvent.change(screen.getByLabelText("amendments.effectiveDate"), { target: { value: "01/10/2026" } });
  expect(charges).toHaveValue(42);
});
