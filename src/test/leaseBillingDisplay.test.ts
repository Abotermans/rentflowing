import { describe, expect, it } from "vitest";
import { advanceBillingView, displayedMonthlyRent, displayedMonthlyTotal } from "@/lib/leaseBillingDisplay";
import { generateHistoricalPaidLeaseReceivables, generateLeaseReceivables } from "@/lib/leaseReceivables";
import type { Lease } from "@/types";

const lease = {
  id: "lease", primaryTenantId: "tenant", coTenantIds: [], propertyId: "p", unitId: "u",
  lifecycleStage: "active", startDate: "2025-01-01", endDate: "2027-12-31",
  dueDayOfMonth: 10, rentFormula: 6, monthlyRent: 1000, monthlyCharges: 0,
  indexationEnabled: true, indexationBaseDate: "2025-01-01", indexationBaseIndex: 100,
  indexationCurrentIndex: 105, indexationFrequency: "yearly",
} as Lease;
const history = { assignments: [], units: [], amendments: [], amendmentChanges: [] };
const today = "2026-12-18";
const options = { currencyCode: "EUR", genId: () => crypto.randomUUID(), today, leadDays: 31 };

describe("advance billing display compared with posted bills", () => {
  it.each([[0, "overdue"], [6000, "overdue"], [6300, "paid"]] as const)(
    "uses the indexed invoice, not the base rent, with %i received",
    (paid, status) => {
      const items = generateLeaseReceivables(lease, options).receivables.map(item =>
        item.dueDate === "2026-07-10" ? { ...item, allocatedAmount: paid, outstandingAmount: item.expectedAmount - paid } : item);
      const { current, next } = advanceBillingView(lease, items, today, history);
      expect(current).toMatchObject({ status, total: 6300, paid, outstanding: 6300 - paid });
      expect(next).toMatchObject({ dueDate: "2027-01-10", outstanding: 6300, status: "open" });
      expect(displayedMonthlyTotal(lease, today)).toBe(1050);
    },
  );

  it("never backfills or issues unindexed bills when an applicable index is missing", () => {
    const missing = { ...lease, indexationCurrentIndex: null };
    expect(() => generateLeaseReceivables(missing, options)).toThrow("missing-index-values");
    expect(() => generateHistoricalPaidLeaseReceivables(missing, options)).toThrow("missing-index-values");
  });

  it("shows a credit as settlement without counting it as cash", () => {
    const withCharges = { ...lease, monthlyCharges: 100 };
    const items = generateLeaseReceivables(withCharges, options).receivables.map(row => {
      const creditedAmount = row.itemType === "charges" ? 50 : 0;
      return { ...row, outstandingAmount: 0, status: "paid" as const,
        allocatedAmount: row.expectedAmount - creditedAmount, creditedAmount };
    });
    expect(advanceBillingView(withCharges, items, today, history).current)
      .toMatchObject({ status: "paid", total: 6900, paid: 6850, credited: 50, outstanding: 0 });
  });

  it("keeps the actual amount after index changes, skips prepaid cycles and labels only estimates as projected", () => {
    const items = generateLeaseReceivables(lease, options).receivables.map(row =>
      ({ ...row, allocatedAmount: row.expectedAmount, outstandingAmount: 0, status: "paid" as const }));
    const view = advanceBillingView({ ...lease, indexationCurrentIndex: 110 }, items, today, history);
    expect(view.current).toMatchObject({ total: 6300, status: "paid" });
    expect(view.next).toMatchObject({ dueDate: "2027-07-10", total: 6600, status: "not-scheduled" });
  });

  it("distinguishes a partial payment due today from an overdue or prepaid bill", () => {
    const items = generateLeaseReceivables(lease, options).receivables.map(row =>
      ({ ...row, allocatedAmount: 600, outstandingAmount: row.expectedAmount - 600 }));
    const view = advanceBillingView(lease, items, "2026-07-10", history);
    expect(view.current).toMatchObject({ status: "partially-paid", outstanding: 5700 });
    expect(view.next).toBe(view.current);
  });

  it("uses actual coverage boundaries, omits all-inclusive charges and flags missing terms", () => {
    const inclusive = { ...lease, monthlyCharges: 400, pricingMode: "all-inclusive" as const, moveOutScheduledDate: "2027-02-28" };
    const { next } = advanceBillingView(inclusive, [], today, history);
    expect(next).toMatchObject({ dueDate: "2027-01-10", total: 2100, chargesTotal: 0 });
    expect(displayedMonthlyTotal(inclusive, today)).toBe(1050);
    const unknown = { ...inclusive, indexationCurrentIndex: null };
    expect(advanceBillingView(unknown, [], today, history).next?.total).toBeNull();
    expect(displayedMonthlyRent(unknown, today)).toBeNull();
    expect(displayedMonthlyRent(unknown, "2025-12-31")).toBe(1000);
  });
});
