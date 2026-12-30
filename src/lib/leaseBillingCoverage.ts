import type { Lease } from "../types/index.ts";
import type { ReceivableItem } from "../types/receivables.ts";
import { computeLeaseIndexation } from "./leaseIndexation.ts";
import { isISOCalendarDate } from "./dateValidation.ts";

export function indexationBillingError(lease: Lease, asOf: string): string | null {
  if (!lease.indexationEnabled || lease.monthlyRent === 0) return null;
  const reason = lease.indexationBaseDate && !isISOCalendarDate(lease.indexationBaseDate)
    ? "missing-base-date"
    : computeLeaseIndexation(lease, asOf).reason;
  return reason === "missing-base-date" || reason === "missing-index-values"
    ? `Indexation cannot be calculated for lease ${lease.id} on ${asOf}: ${reason}.`
    : null;
}

// The due day need not be the service start. Clamp each month from the
// original anchor, not from the previous (possibly shorter) month.
export function serviceStart(month: string, anchor: string, offset = 0): string {
  const [year, m] = month.split("-").map(Number);
  const day = Math.min(Number(anchor.slice(8)), new Date(Date.UTC(year, m + offset, 0)).getUTCDate());
  return new Date(Date.UTC(year, m - 1 + offset, day)).toISOString().slice(0, 10);
}

export function isCycleBoundary(date: string, anchor: string, months: number): boolean {
  const offset = (Number(date.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12
    + Number(date.slice(5, 7)) - Number(anchor.slice(5, 7));
  return offset >= 0 && offset % months === 0 && serviceStart(date, anchor) === date;
}

export function billingEnd(lease: Lease): string | undefined {
  const closed = lease.lifecycleStage === "ended" || lease.lifecycleStage === "terminated";
  const planned = closed ? [] : [lease.moveOutScheduledDate, lease.intendedMoveOutDate];
  return [lease.endDate, lease.moveOutActualDate, ...planned]
    .filter((date): date is string => !!date).sort()[0];
}

export function protectedBill(row: ReceivableItem, linked: ReadonlySet<string>): boolean {
  return !["open", "overdue"].includes(row.status) || row.allocatedAmount !== 0 ||
    (row.creditedAmount ?? 0) !== 0 || linked.has(row.id) ||
    (row.outstandingAmount != null && row.expectedAmount != null && row.outstandingAmount !== row.expectedAmount);
}

/** Check even protected periods beyond the current lead-time horizon. */
export function incompatibleBillingRows(
  lease: Lease,
  anchor: string,
  fromDate: string,
  rows: readonly ReceivableItem[],
  linked: ReadonlySet<string>,
  previousLease?: Lease,
): ReceivableItem[] {
  const months = lease.rentFormula || 1;
  const end = billingEnd(lease);
  return rows.filter(row => {
    if (row.leaseId !== lease.id || row.origin !== "lease-schedule" ||
        !["rent", "charges"].includes(row.itemType) || row.status === "cancelled") return false;
    if (row.dueDate >= fromDate && !protectedBill(row, linked)) return false;
    const period = row.periodMonth || row.dueDate.slice(0, 7);
    if (row.cycleEndDate ? row.cycleEndDate < fromDate : period < fromDate.slice(0, 7)) return false;
    if (!row.periodMonth || !isISOCalendarDate(period + "-01")) return true;
    const start = serviceStart(period, anchor);
    if (!isCycleBoundary(start, anchor, months) || (end && start > end)) return true;
    const next = new Date(serviceStart(period, anchor, months));
    next.setUTCDate(next.getUTCDate() - 1);
    const last = next.toISOString().slice(0, 10);
    if (!row.cycleEndDate) {
      // Legacy calendar-month invoices have no stored end. Keep them only
      // where neither the anchor nor the full month's coverage is changing.
      const priorEnd = previousLease && billingEnd(previousLease);
      return !(months === 1 && previousLease?.rentFormula === 1 &&
        previousLease.startDate === lease.startDate && anchor === lease.startDate &&
        anchor.endsWith("-01") && period === row.dueDate.slice(0, 7) &&
        (!priorEnd || priorEnd >= last) && (!end || end >= last));
    }
    return row.cycleEndDate !== (end && end < last ? end : last);
  });
}
