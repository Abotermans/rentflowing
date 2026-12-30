import type { Lease, LeaseUnitAssignment } from "@/types";
import type { ReceivableItem } from "@/types/receivables";
import type { IntegrityState } from "./integrity/types";
import { leaseForBillingCycle } from "./amendments";
import { billingEnd, indexationBillingError } from "./leaseBillingCoverage";
import { resolveBillingHistory, type BillingHistory } from "./leaseBillingTerms";
import { computeCycles, getRentFormulaSegmentStart } from "./leaseCycles";
import { getCurrentUnitRentShares, getIndexedMonthlyRent, getIndexedRentTotal } from "./leaseIndexation";
import { hasContractualCharges } from "./leasePricing";
import { cycleDueDate, getOpenEndedReceivableThroughDate } from "./leaseReceivables";
import { roundMoney } from "./money";

type PricingHistory = Pick<IntegrityState, "leases" | "leaseUnitAssignments" | "units" | "amendments" | "amendmentChanges">;

/** The last activation snapshot can include units whose assignments have since ended. */
export function displayedMonthlyPricing(
  lease: Lease, today: string, history?: PricingHistory,
  assignments?: readonly Pick<LeaseUnitAssignment, "unitId" | "rentShare">[],
) {
  const end = billingEnd(lease);
  const asOf = end && end < today ? end : today < lease.startDate ? lease.startDate : today;
  const amended = history?.amendments?.some(a => a.leaseId === lease.id
    && (a.status === "active" || a.status === "ended" || a.status === "terminated"));
  const dated = amended ? leaseForBillingCycle(lease, asOf, asOf, history) : lease;
  const rent = indexationBillingError(dated, asOf) ? null : roundMoney(getIndexedMonthlyRent(dated, asOf));
  const charges = hasContractualCharges(dated) ? dated.monthlyCharges ?? 0 : 0;
  const total = rent === null ? null : roundMoney(rent + charges);
  const unitRentShares = rent !== null && assignments ? getCurrentUnitRentShares(dated, assignments, asOf) : null;
  return { rent, charges, total, unitRentShares };
}

export function displayedMonthlyRent(lease: Lease, today: string, history?: PricingHistory) {
  return displayedMonthlyPricing(lease, today, history).rent;
}

export function displayedMonthlyTotal(lease: Lease, today: string, history?: PricingHistory) {
  return displayedMonthlyPricing(lease, today, history).total;
}

/** Posted bills are authoritative. Only unbilled cycles use projected terms. */
export function advanceBillingView(
  lease: Lease, items: readonly ReceivableItem[], today: string, history: BillingHistory,
) {
  const startDate = getRentFormulaSegmentStart(lease, today, history.amendments, history.amendmentChanges);
  const endDate = billingEnd(lease) || getOpenEndedReceivableThroughDate(
    today, lease.rentFormula, startDate, (lease.rentFormula || 1) * 31, lease.dueDayOfMonth,
  );
  const byMonth = new Map<string, ReceivableItem[]>();
  for (const r of items) {
    if (r.leaseId !== lease.id || r.origin !== "lease-schedule" || !["rent", "charges"].includes(r.itemType)) continue;
    const key = r.periodMonth ?? r.dueDate.slice(0, 7);
    const rows = byMonth.get(key) ?? [];
    rows.push(r);
    byMonth.set(key, rows);
  }
  let terms: ReturnType<typeof resolveBillingHistory> | undefined;
  try {
    terms = resolveBillingHistory(lease, today, history);
  } catch {
    // Incomplete historical terms cannot be projected. Posted rows still stand.
  }
  const cycles = computeCycles({ ...lease, startDate, endDate }).map(cycle => {
    const nominal = cycleDueDate(cycle.startDate, lease.dueDayOfMonth);
    const scheduled = cycle.index === 1 && startDate > lease.startDate && nominal < startDate ? startDate : nominal;
    const rows = byMonth.get(cycle.startDate.slice(0, 7)) ?? [];
    const bills = rows.filter(row => row.status !== "cancelled" && row.status !== "written-off");
    const unpaid = bills.filter(row => row.outstandingAmount > 0);
    const dueDate = (unpaid.length ? unpaid : bills).map(r => r.dueDate).sort()[0] ?? scheduled;
    const sum = (rows: ReceivableItem[], value: "expectedAmount" | "allocatedAmount" | "outstandingAmount") =>
      roundMoney(rows.reduce((total, row) => total + row[value], 0));
    const paid = sum(bills, "allocatedAmount");
    const credited = roundMoney(bills.reduce((amount, row) => amount + (row.creditedAmount ?? 0), 0));
    const settled = roundMoney(paid + credited);
    if (rows.length) {
      const outstanding = sum(unpaid, "outstandingAmount");
      const total = sum(bills, "expectedAmount");
      const status = !bills.length ? (rows.some(r => r.status === "written-off") ? "written-off" : "cancelled")
        : unpaid.some(r => r.status === "disputed") ? "disputed"
        : outstanding === 0 && total > 0 && settled >= total ? "paid"
        : dueDate < today && outstanding > 0 ? "overdue"
        : settled > 0 ? "partially-paid" : dueDate > today ? "open" : "due";
      return {
        ...cycle, dueDate, paid, credited, outstanding, total, status,
        rentTotal: sum(bills.filter(row => row.itemType === "rent"), "expectedAmount"),
        chargesTotal: sum(bills.filter(row => row.itemType === "charges"), "expectedAmount"),
      } as const;
    }
    let dated: Lease | undefined;
    try {
      dated = terms?.leaseForCycle(cycle.startDate, scheduled);
    } catch {
      // The bank or owner may not have provided the next annual index yet.
    }
    const rentTotal = dated ? getIndexedRentTotal(dated, cycle.startDate, cycle.months) : null;
    const chargesTotal = dated ? (hasContractualCharges(dated) ? roundMoney(dated.monthlyCharges * cycle.months) : 0) : null;
    const total = rentTotal === null || chargesTotal === null ? null : roundMoney(rentTotal + chargesTotal);
    return { ...cycle, dueDate, paid, credited, outstanding: total, rentTotal, chargesTotal, total, status: "not-scheduled" } as const;
  });
  const current = cycles.find(c => c.startDate <= today && today <= c.endDate);
  const next = cycles.find(c => c.dueDate >= today && c.outstanding !== 0 && c.status !== "disputed");
  return { cycles, current, next };
}
