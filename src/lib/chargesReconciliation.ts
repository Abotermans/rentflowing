import type { Lease, LeaseUnitAssignment, Unit } from "@/types";
import type { ReceivableItem } from "@/types/receivables";
import type { CostAllocationResult, CostEntry, RecoveryType } from "@/types/costs";
import { getCostRecognitionWindow, recognizeAmountForPeriod } from "@/lib/costRecognition";
import { getRentFormulaSegmentStart } from "@/lib/leaseCycles";
import { serviceStart } from "@/lib/leaseBillingCoverage";
import { cycleDueDate } from "@/lib/leaseReceivables";
import type { LeaseAmendment, LeaseAmendmentChange } from "@/types/amendments";
import { periodCostSplits } from "@/lib/costPeriodSplits";
import { splitCostRecovery } from "@/lib/costRecovery";
import type { ChargesReconciliation } from "@/types/chargesReconciliation";
import { localTodayISO } from "@/lib/calendarToday";
import { getLeaseOccupancyEndDate } from "@/lib/occupancy";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ReconciliationWindow {
  start: string; // YYYY-MM-DD inclusive
  end: string;   // YYYY-MM-DD inclusive
}

export function findOverlappingReconciliation<T extends { periodStart: string; periodEnd: string }>(
  window: ReconciliationWindow,
  history: readonly T[],
): T | undefined {
  return history.find(row => row.periodStart <= window.end && row.periodEnd >= window.start);
}

export interface ReconciliationCostLine {
  costEntryId: string;
  unitId?: string;
  unitLabel?: string;
  label: string;
  costPeriodStart: string;
  costPeriodEnd: string;
  fullRecoverable: number;
  overlapDays: number;
  totalDays: number;
  proRataFactor: number;
  proRatedRecoverable: number;
}

export interface ReconciliationBreakdown {
  window: ReconciliationWindow;
  sourceVersions: {
    lease: Record<string, string>;
    currency: string;
    formulas: Record<string, string>;
    formulaChanges: Record<string, string>;
    assignments: Record<string, string>;
    costs: Record<string, string>;
    allocations: Record<string, string>;
  };
  provisionsBilled: number;
  provisionsCollected: number;
  debtorConflict: boolean;
  actualRecoverable: number;
  /** Positive means billed in excess of costs, not necessarily overpaid. */
  delta: number;
  lines: ReconciliationCostLine[];
}

interface ReconciliationContext {
  assignments: readonly LeaseUnitAssignment[];
  units: readonly Unit[];
  currencyCode?: string;
  amendments?: readonly LeaseAmendment[];
  amendmentChanges?: readonly LeaseAmendmentChange[];
  history?: readonly (ChargesReconciliation & { serviceCoverage?: boolean })[];
}

function versions(rows: readonly { id: string; updatedAt: string }[]): Record<string, string> {
  return Object.fromEntries(rows.map(row => [row.id, row.updatedAt]));
}

// Match charge_service_period in SQL. Old settlements took a whole provision
// on its due date: don't split that same bill again at the migration boundary.
function provisionPeriod(lease: Lease, bill: ReceivableItem, context?: ReconciliationContext): ReconciliationWindow {
  const due = { start: bill.dueDate, end: bill.dueDate };
  if (bill.origin !== "lease-schedule" || !lease.startDate) return due;
  const month = bill.dueDate.slice(0, 7);
  const monthEnd = cycleDueDate(bill.dueDate, 31);
  const cycleEnd = bill.cycleEndDate ?? monthEnd;
  const end = minISO(cycleEnd, getLeaseOccupancyEndDate(lease) ?? cycleEnd);
  const anchor = getRentFormulaSegmentStart(lease, minISO(end, monthEnd),
    context?.amendments ?? [], context?.amendmentChanges ?? []);
  const start = serviceStart(month, anchor);
  if (start > end || context?.history?.some(row => row.leaseId === lease.id && !row.serviceCoverage
    && ((row.periodStart <= end && row.periodEnd >= start)
      || (row.periodStart <= due.start && row.periodEnd >= due.end)))) return due;
  return { start, end };
}

// ===== Lease-wide cost overview =====

export interface LeaseCostOverviewLine {
  costEntryId: string;
  costLabel: string;
  recoveryType: RecoveryType;
  recoverablePercentage: number | null;
  /** Full cost amount (before any unit split). */
  costFullAmount: number;
  unitId: string;
  unitLabel: string;
  assignmentStart: string;
  assignmentEnd: string;
  costPeriodStart: string;
  costPeriodEnd: string;
  overlapDays: number;
  totalDays: number;
  proRataFactor: number;
  /** Full allocation share for that unit (before time pro-rata). */
  allocatedAmount: number;
  recoverableAmount: number;
  ownerBurdenAmount: number;
  /** After time pro-rata against the assignment window. */
  proRatedAllocated: number;
  proRatedRecoverable: number;
  proRatedOwnerBurden: number;
  addedByAmendment: boolean;
  removedByAmendment: boolean;
}

export interface LeaseCostOverview {
  lines: LeaseCostOverviewLine[];
  totals: { allocated: number; recoverable: number; ownerBurden: number; fullAllocated: number; fullRecoverable: number };
}

function maxISO(a: string, b: string) { return a > b ? a : b; }
function minISO(a: string, b: string) { return a < b ? a : b; }

/**
 * Compute every cost allocated to the units assigned to a lease (primary +
 * ancillary, including units added or removed via amendments), pro-rated by:
 *   - the allocation share already split across units by the allocation engine;
 *   - the overlap (in days) between the cost period and the unit-assignment
 *     window intersected with the lease period.
 *
 * Pure — no state mutations. Suitable for useMemo on render.
 */
export function computeLeaseCostOverview(
  lease: Lease,
  assignments: readonly LeaseUnitAssignment[],
  units: readonly Unit[],
  allocations: readonly CostAllocationResult[],
  costEntries: readonly CostEntry[],
  opts: { windowOverride?: ReconciliationWindow; todayISO?: string } = {},
): LeaseCostOverview {
  const today = opts.todayISO ?? localTodayISO();
  const leaseStart = lease.startDate;
  const leaseEnd = getLeaseOccupancyEndDate(lease) ?? today;
  const winStart = opts.windowOverride ? maxISO(opts.windowOverride.start, leaseStart) : leaseStart;
  const winEnd = opts.windowOverride ? minISO(opts.windowOverride.end, leaseEnd) : leaseEnd;

  const leaseAssignments = assignments.filter(a => a.leaseId === lease.id);
  const lines: LeaseCostOverviewLine[] = [];

  for (const a of leaseAssignments) {
    const aStart = maxISO(a.startDate, winStart);
    const aEnd = minISO(a.endDate ?? leaseEnd, winEnd);
    if (aStart > aEnd) continue;
    const unit = units.find(u => u.id === a.unitId);
    const unitLabel = unit ? (unit.unitLabel || unit.unitCode || unit.id) : a.unitId;
    const addedByAmendment = a.startDate > leaseStart;
    const removedByAmendment = !!a.endDate && a.endDate < leaseEnd;

    for (const cost of costEntries) {
      if (cost.unitId && cost.unitId !== a.unitId) continue;
      if (lease.propertyId && cost.propertyId !== lease.propertyId) continue;
      for (const row of periodCostSplits(cost, allocations, { start: aStart, end: aEnd }, true)) {
        if (row.unitId !== a.unitId) continue;
        lines.push({
          ...row,
          costEntryId: cost.id,
          costLabel: cost.label || cost.invoiceReference || "—",
          recoveryType: cost.recoveryType,
          recoverablePercentage: cost.recoveryType === "partially-recoverable" ? cost.recoverablePercentage ?? 50 : null,
          costFullAmount: cost.amount,
          unitLabel,
          assignmentStart: aStart,
          assignmentEnd: aEnd,
          addedByAmendment,
          removedByAmendment,
        });
      }
    }
  }

  // Sort: by cost label, then unit label, then assignment start
  lines.sort((x, y) =>
    x.costLabel.localeCompare(y.costLabel)
    || x.unitLabel.localeCompare(y.unitLabel)
    || x.assignmentStart.localeCompare(y.assignmentStart),
  );

  const totals = lines.reduce(
    (s, l) => ({
      allocated: s.allocated + l.proRatedAllocated,
      recoverable: s.recoverable + l.proRatedRecoverable,
      ownerBurden: s.ownerBurden + l.proRatedOwnerBurden,
      fullAllocated: s.fullAllocated + l.allocatedAmount,
      fullRecoverable: s.fullRecoverable + l.recoverableAmount,
    }),
    { allocated: 0, recoverable: 0, ownerBurden: 0, fullAllocated: 0, fullRecoverable: 0 },
  );
  return {
    lines,
    totals: {
      allocated: round2(totals.allocated),
      recoverable: round2(totals.recoverable),
      ownerBurden: round2(totals.ownerBurden),
      fullAllocated: round2(totals.fullAllocated),
      fullRecoverable: round2(totals.fullRecoverable),
    },
  };
}

/** Include sibling rows when an invoice is split across units. */
export function proRateAllocation(
  alloc: CostAllocationResult,
  cost: CostEntry,
  window: ReconciliationWindow,
  siblings: readonly CostAllocationResult[] = [alloc],
): ReconciliationCostLine | null {
  return aggregateCostLine(cost, periodCostSplits(cost, siblings, window, true)
    .filter(row => row.unitId === alloc.unitId));
}

function proRateRecoverable(
  cost: CostEntry,
  recoverableAmount: number,
  costStart: string,
  costEnd: string,
  window: ReconciliationWindow,
): ReconciliationCostLine | null {
  if (!costStart || !costEnd || recoverableAmount <= 0) return null;
  return aggregateCostLine(cost, periodCostSplits(cost, [], window, true));
}

// Legacy callers without lease assignments return one line per template.
function aggregateCostLine(cost: CostEntry, rows: ReturnType<typeof periodCostSplits>): ReconciliationCostLine | null {
  if (!rows.length) return null;
  const totalDays = rows.reduce((sum, row) => sum + row.totalDays, 0);
  const overlapDays = rows.reduce((sum, row) => sum + row.overlapDays, 0);
  return {
    costEntryId: cost.id,
    label: cost.label || cost.invoiceReference || "—",
    costPeriodStart: rows[0].costPeriodStart,
    costPeriodEnd: rows[rows.length - 1].costPeriodEnd,
    fullRecoverable: round2(rows.reduce((sum, row) => sum + row.recoverableAmount, 0)),
    overlapDays, totalDays,
    proRataFactor: overlapDays / totalDays,
    proRatedRecoverable: round2(rows.reduce((sum, row) => sum + row.proRatedRecoverable, 0)),
  };
}

/**
 * Compute a full reconciliation for the lease over the given window.
 * Pure — does not mutate state.
 *
 *  - Signed bills include provision credits, but never an earlier settlement.
 *    Collections are informational: unpaid provisions remain collectible.
 *  - `actualRecoverable` = sum of pro-rated recoverable amounts for every unit
 *    assigned to the lease across the window.
 *  - `delta` = provisionsBilled - actualRecoverable. Positive => surplus.
 */
export function computeReconciliation(
  lease: Lease,
  window: ReconciliationWindow,
  receivables: ReceivableItem[],
  allocations: CostAllocationResult[],
  costEntries: CostEntry[],
  context?: ReconciliationContext,
): ReconciliationBreakdown {
  const debtor = lease.billingTenantId ?? lease.primaryTenantId;
  let debtorConflict = !debtor;
  let provisionsBilled = 0;
  let provisionsCollected = 0;
  for (const bill of receivables) {
    if (bill.leaseId !== lease.id || bill.itemType !== "charges"
      || bill.status === "cancelled" || bill.status === "written-off"
      || (context?.currencyCode && bill.currencyCode !== context.currencyCode)) continue;
    const { start, end } = provisionPeriod(lease, bill, context);
    if (start > window.end || end < window.start) continue;
    if (bill.tenantId !== debtor) debtorConflict = true;
    const amount = bill.expectedAmount ?? (bill.allocatedAmount + (bill.creditedAmount ?? 0) + (bill.outstandingAmount ?? 0));
    // Difference of cumulative cents conserves both totals across adjacent windows.
    provisionsBilled += recognizeAmountForPeriod(amount, start, end, window);
    provisionsCollected += recognizeAmountForPeriod(bill.allocatedAmount, start, end, window);
  }
  provisionsBilled = round2(provisionsBilled);
  provisionsCollected = round2(provisionsCollected);

  // Include the complete candidate set, even invoices currently yielding no
  // line and sibling allocations used to apportion fractional cents.
  const assignments = context?.assignments.filter(row => row.leaseId === lease.id) ?? [];
  const unitIds = new Set(assignments.length ? assignments.map(row => row.unitId) : [lease.unitId]);
  const costs = costEntries.filter(cost =>
    (!lease.propertyId || cost.propertyId === lease.propertyId)
    && (!context?.currencyCode || cost.currencyCode === context.currencyCode)
    && cost.status === "active" && cost.recoveryType !== "informational"
    && (!cost.unitId || unitIds.has(cost.unitId)));
  const shared = new Set(costs.filter(cost => !cost.unitId).map(cost => cost.id));
  const applied = context?.amendments?.filter(row => row.leaseId === lease.id
    && ["active", "ended", "terminated"].includes(row.status)) ?? [];
  const appliedIds = new Set(applied.map(row => row.id));
  const formulaChanges = context?.amendmentChanges?.filter(row =>
    row.fieldName === "rentFormula" && appliedIds.has(row.amendmentId)) ?? [];
  const formulaIds = new Set(formulaChanges.map(row => row.amendmentId));
  const sourceVersions = {
    lease: versions([lease]), currency: context?.currencyCode ?? "EUR",
    formulas: versions(applied.filter(row => formulaIds.has(row.id))), formulaChanges: versions(formulaChanges),
    assignments: versions(assignments), costs: versions(costs),
    allocations: versions(allocations.filter(row => shared.has(row.costEntryId) && row.propertyId === lease.propertyId)),
  };

  const lines: ReconciliationCostLine[] = [];
  if (context && assignments.length) {
    const overview = computeLeaseCostOverview(lease, assignments, context.units, allocations, costs, {
      windowOverride: window, todayISO: window.end,
    });
    for (const row of overview.lines) {
      if (row.proRatedRecoverable === 0) continue;
      lines.push({
        costEntryId: row.costEntryId,
        unitId: row.unitId,
        unitLabel: row.unitLabel,
        label: row.costLabel,
        costPeriodStart: row.costPeriodStart,
        costPeriodEnd: row.costPeriodEnd,
        fullRecoverable: row.recoverableAmount,
        overlapDays: row.overlapDays,
        totalDays: row.totalDays,
        proRataFactor: row.proRataFactor,
        proRatedRecoverable: row.proRatedRecoverable,
      });
    }
  } else {
    for (const alloc of allocations) {
      if (alloc.unitId !== lease.unitId) continue;
      if (alloc.recoverableAmount <= 0) continue;
      const cost = costs.find(c => c.id === alloc.costEntryId);
      if (!cost || cost.unitId !== null) continue;
      const line = proRateAllocation(alloc, cost, window, allocations);
      if (line && line.proRatedRecoverable > 0) lines.push(line);
    }
    for (const cost of costs) {
      if (cost.unitId !== lease.unitId || cost.status !== "active") continue;
      const recoverable = splitCostRecovery(cost.amount, cost.recoveryType, cost.recoverablePercentage).recoverableAmount;
      if (recoverable <= 0) continue;
      const recognitionWindow = getCostRecognitionWindow(cost);
      const line = proRateRecoverable(cost, recoverable, recognitionWindow.start, recognitionWindow.end ?? recognitionWindow.start, window);
      if (line && line.proRatedRecoverable > 0) lines.push(line);
    }
  }

  const actualRecoverable = round2(lines.reduce((s, l) => s + l.proRatedRecoverable, 0));
  const delta = round2(provisionsBilled - actualRecoverable);

  return { window, sourceVersions, provisionsBilled, provisionsCollected, debtorConflict, actualRecoverable, delta, lines };
}

/**
 * Suggest a default resolution based on the delta sign.
 *  - delta > 0 → surplus → carry-forward by default (operator can switch to refund).
 *  - delta < 0 → tenant owes → owe.
 *  - delta == 0 → none.
 */
export function suggestResolution(delta: number): ChargesReconciliation["resolution"] {
  if (Math.abs(delta) < 0.01) return "none";
  return delta > 0 ? "carry-forward" : "owe";
}
