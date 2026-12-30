import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getUnitProfitability } from "@/lib/profitability";
import { formatCurrency } from "@/lib/formatters";
const mock = vi.hoisted(() => ({ report: null as unknown }));
vi.mock("@/hooks/use-loans", () => ({ useLoans: () => ({ loans: [], writable: false }) }));
vi.mock("@/context/AppContext", () => ({ useAppData: () => ({
  units: [{ id: "unit", propertyId: "property" }],
  properties: [{ id: "property", currencyCode: "EUR", locale: "en-GB", timeZone: "Europe/Brussels" }],
  getActiveLease: () => ({ monthlyRent: 1000, pricingMode: "all-inclusive", chargesBillingMode: "flat-rate" }),
}) }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-profitability", () => ({ useUnitProfitability: () => mock.report }));
vi.mock("@/hooks/use-business-now", () => ({ useBusinessNow: () => new Date("2026-11-19T10:00:00Z") }));
import { UnitProfitabilitySection } from "@/components/profitability/UnitProfitabilitySection";

describe("all-inclusive period KPIs", () => {
  beforeEach(() => {
    const report = getUnitProfitability("unit", { units: [], leases: [], assignments: [], receivables: [], receipts: [], allocations: [], costEntries: [], costAllocations: [] }, null);
    mock.report = { ...report, currencyCode: "EUR", revenue: { ...report.revenue, billedRent: 350 }, costs: { ...report.costs, totalActual: 125 } };
  });
  const kpi = (label: string) => within(screen.getByText(label).parentElement!.parentElement!);
  it("keeps period selection separate from collapsing the report", () => {
    render(<UnitProfitabilitySection unitId="unit" />);
    fireEvent.click(screen.getByRole("button", { name: "prof.period.ytd" }));
    expect(screen.getByText("01/01/2026 – 19/11/2026")).toBeVisible();
    const trigger = screen.getByRole("button", { name: "prof.title" });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(screen.getByRole("button", { name: "prof.period.ytd" })).toHaveAttribute("aria-pressed", "true");
  });
  it("hides the summary and detail when the currency is unreliable", () => {
    mock.report = { ...mock.report as object, currencyMismatches: ["GBP"] };
    render(<UnitProfitabilitySection unitId="unit" />);
    expect(screen.getByRole("alert")).toHaveTextContent("prof.currencyMismatch");
    expect(screen.queryByText("prof.net")).not.toBeInTheDocument();
    expect(screen.queryByText("prof.breakdown")).not.toBeInTheDocument();
  });
  it("uses attributed billed rent and recognized costs, not a rounded month count times the current rent", () => {
    render(<UnitProfitabilitySection unitId="unit" />);
    expect(kpi("prof.allInclusive.billedAmount").getByText(formatCurrency(350, "EUR", "en-GB"), { normalizer: text => text })).toBeInTheDocument();
    expect(kpi("prof.allInclusive.netContribution").getByText(formatCurrency(225, "EUR", "en-GB"), { normalizer: text => text })).toBeInTheDocument();
    expect(kpi("prof.allInclusive.occupancyCostRatio").getByText("35.7%")).toBeInTheDocument();
    expect(screen.queryByText("leases.allInclusive.amountLabel")).not.toBeInTheDocument();
  });
  it("does not invent period income or divide by zero when nothing was billed", () => {
    const report = mock.report as ReturnType<typeof getUnitProfitability>;
    mock.report = { ...report, revenue: { ...report.revenue, billedRent: 0 } };
    render(<UnitProfitabilitySection unitId="unit" />);
    expect(kpi("prof.allInclusive.billedAmount").getByText(formatCurrency(0, "EUR", "en-GB"), { normalizer: text => text })).toBeInTheDocument();
    expect(kpi("prof.allInclusive.netContribution").getByText(formatCurrency(-125, "EUR", "en-GB"), { normalizer: text => text })).toBeInTheDocument();
    expect(kpi("prof.allInclusive.occupancyCostRatio").getByText("—")).toBeInTheDocument();
  });
});
