import type { IntegrityState } from "../integrity/types";
import { computeReceivableStatus, type ReceivableItem } from "@/types/receivables";
import {
  getLeaseBillingSlotKey,
  generateLeaseReceivables,
  getOpenEndedReceivableThroughDate,
} from "../leaseReceivables";
import { getRentFormulaSegmentStart } from "../leaseCycles";
import { billingEnd } from "../leaseBillingCoverage";
import { planAmendmentActivation } from "../amendmentActivationPlan";
import { compareAmendments } from "../amendmentOrder";
import { attributedAmount, getReceivableUnitAttribution } from "../receivableUnitAttribution";
import { remainingPayments, type Loan } from "./ledger";
import { matches, duePortion, type Scope } from "./report";
import { costAmount, costOccurrences, minor, type CostPayment } from "./cash";
import { paymentDate } from "./schedule";

export interface MonthFlow {
  month: string;
  income: number | null;
  expenses: number;
  repayments: number | null;
  net: number | null;
  unassignedIncome?: number;
}
// Mirror the settlement trigger for simulated bills. Only the unapplied
// balance of an explicit carry-forward can reduce projected collections.
function projectChargeCredits(state: IntegrityState, today: string): IntegrityState {
  const credits = state.chargesReconciliations?.filter(s => s.resolution === "carry-forward" && s.delta > 0)
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd) || a.id.localeCompare(b.id));
  if (!credits?.length) return state;
  const items = new Map(state.receivableItems.map(row => [row.id, row]));
  const charges = state.receivableItems.filter(row => row.itemType === "charges" && row.expectedAmount > 0
    && row.outstandingAmount > 0 && ["open", "overdue", "partially-paid"].includes(row.status))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  function offset(row: ReceivableItem, cents: number) {
    const remaining = minor(row.outstandingAmount) - cents;
    const next = { ...row, creditedAmount: (minor(row.creditedAmount ?? 0) + cents) / 100, outstandingAmount: remaining / 100 };
    next.status = remaining === 0 ? "paid" : remaining < 0 ? "open" : computeReceivableStatus(next, today);
    items.set(row.id, next);
  }
  for (const settlement of credits) {
    const credit = settlement.receivableItemId && items.get(settlement.receivableItemId);
    if (!credit || credit.leaseId !== settlement.leaseId || !credit.tenantId || !credit.propertyId ||
      credit.status !== "open" || credit.itemType !== "charges-adjustment" ||
      credit.expectedAmount !== -settlement.delta || credit.outstandingAmount >= 0) continue;
    const balance = -minor(credit.outstandingAmount);
    let available = balance;
    for (const candidate of charges) {
      const row = items.get(candidate.id)!;
      if (row.leaseId !== credit.leaseId || row.propertyId !== credit.propertyId || row.tenantId !== credit.tenantId ||
        row.currencyCode !== credit.currencyCode || row.dueDate <= settlement.periodEnd || !row.outstandingAmount) continue;
      const applied = Math.min(available, minor(row.outstandingAmount));
      offset(row, applied);
      available -= applied;
      if (!available) break;
    }
    if (balance !== available) offset(credit, available - balance);
  }
  return { ...state, receivableItems: [...items.values()] };
}

export function projectRent(source: IntegrityState, today: string, until: string, scope?: Scope) {
  const warnings = new Set<string>();
  // Use the activation order both when applying pending changes and replaying their terms.
  const amendments = [...source.amendments].sort(compareAmendments);
  let sequence = 0;
  const genId = () => "projection-" + ++sequence;
  const horizon = (from: string) => Math.ceil((Date.parse(until) - Date.parse(from)) / 86400000);
  const items = [...source.receivableItems];
  const slots = new Set(items.filter((r) => r.origin === "lease-schedule").map(getLeaseBillingSlotKey));
  const relevant = new Set<string>();
  for (const lease of source.leases) {
    if (scope && scope.propertyId !== lease.propertyId) continue;
    if (!["active", "signed"].includes(lease.lifecycleStage) || lease.startDate > until) continue;
    relevant.add(lease.id);
    const property = source.properties.find((p) => p.id === lease.propertyId);
    const assignments = source.leaseUnitAssignments.filter((a) => a.leaseId === lease.id);
    if (!property || !assignments.length || !lease.primaryTenantId || !(lease.rentFormula > 0)) {
      warnings.add(lease.id);
      continue;
    }
    const segment = getRentFormulaSegmentStart(lease, today, amendments, source.amendmentChanges);
    try {
      const generated = generateLeaseReceivables(lease, {
        today,
        leadDays: horizon(today),
        genId,
        currencyCode: property.currencyCode,
        history: { assignments, units: source.units, amendments, amendmentChanges: source.amendmentChanges },
        scheduleStartDate: segment,
        openEndedThroughDate: lease.endDate
          ? undefined
          : getOpenEndedReceivableThroughDate(
              today,
              lease.rentFormula,
              segment,
              horizon(today),
              lease.dueDayOfMonth,
            ),
      });
      if (generated.unassignedCycleStarts.some((d) => d >= today && d <= until)) warnings.add(lease.id);
      for (const row of generated.receivables) {
        const key = getLeaseBillingSlotKey(row);
        if (row.dueDate >= today && row.dueDate <= until && !slots.has(key)) {
          items.push(row);
          slots.add(key);
        }
      }
    } catch {
      warnings.add(lease.id);
    }
  }
  // Simulate each activation in chronological order, exclusively in this snapshot.
  let state: IntegrityState = { ...source, amendments, receivableItems: items };
  const pending = amendments
    .filter((a) => a.status === "scheduled" && relevant.has(a.leaseId) && a.effectiveDate <= until);
  for (const amendment of pending) {
    try {
      const result = planAmendmentActivation(amendment.id, state, {
        genId,
        businessDate: amendment.effectiveDate,
        timestamp: amendment.effectiveDate + "T00:00:00Z",
        receivableLeadDays: horizon(amendment.effectiveDate),
      });
      if (!result.ok) {
        warnings.add(amendment.leaseId);
        continue;
      }
      const p = result.plan;
      state = {
        ...state,
        leases: state.leases.map((l) => (l.id === p.lease.id ? p.lease : l)),
        tenants: p.tenants,
        amendments: p.amendments,
        leaseUnitAssignments: p.assignments,
        receivableItems: p.receivables,
      };
    } catch {
      warnings.add(amendment.leaseId);
    }
  }
  return { state: projectChargeCredits(state, today), warnings };
}

export function cashOutlook(
  source: IntegrityState,
  loans: Loan[],
  payments: CostPayment[],
  today: string,
  scope?: Scope,
) {
  const first = today.slice(0, 7) + "-01";
  const until = new Date(Date.parse(paymentDate(first, 12)) - 86400000).toISOString().slice(0, 10);
  const { state, warnings } = projectRent(source, today, until, scope);
  const context = { ...state, assignments: state.leaseUnitAssignments, receivables: state.receivableItems };
  const byCurrency = new Map<string, (MonthFlow & { repayments: number })[]>();
  function rows(currency: string) {
    if (!byCurrency.has(currency))
      byCurrency.set(
        currency,
        Array.from({ length: 12 }, (_, i) => ({
          month: paymentDate(first, i).slice(0, 7),
          income: 0,
          expenses: 0,
          repayments: 0,
          net: 0,
        })),
      );
    return byCurrency.get(currency)!;
  }
  const month = (currency: string, date: string) => rows(currency).find((r) => r.month === date.slice(0, 7))!;
  const inside = (d: string) => d >= today && d <= until;
  // A historical billing slot may contain separate unit rows. Validate the complete
  // group, including paid rows, before deciding which outstanding amounts to include.
  const slots = new Map<string, typeof state.receivableItems[number][]>();
  const leases = new Map(state.leases.map(l => [l.id, l]));
  for (const item of state.receivableItems) {
    if (item.origin !== "lease-schedule" || item.status === "cancelled" || !inside(item.dueDate)) continue;
    const key = getLeaseBillingSlotKey(item);
    const group = slots.get(key) ?? [];
    group.push(item);
    slots.set(key, group);
  }
  for (const r of state.receivableItems) {
    if (
      !inside(r.dueDate) ||
      !["rent", "charges", "charges-adjustment", "late-fee", "repair-recharge"].includes(r.itemType) ||
      !["open", "partially-paid", "overdue"].includes(r.status) ||
      r.outstandingAmount <= 0 ||
      (scope && r.propertyId !== scope.propertyId)
    )
      continue;
    const scheduled = r.origin === "lease-schedule";
    if (scheduled) {
      const lease = r.leaseId && leases.get(r.leaseId);
      if (!lease) continue;
      // A contractual due day may fall after the last day of service.
      if (!["active", "signed"].includes(lease.lifecycleStage)) {
        const last = billingEnd(lease);
        if (!["ended", "terminated"].includes(lease.lifecycleStage) || !last || (r.cycleEndDate ?? r.dueDate) > last) continue;
      }
    }
    const group = scheduled ? slots.get(getLeaseBillingSlotKey(r)) : undefined;
    const split = !!group && group.length > 1;
    const allocation = split || scope?.unitId ? getReceivableUnitAttribution(r, context) : undefined;
    const invalidSplit = split && (allocation?.kind !== "direct" || !["rent", "charges"].includes(r.itemType)
      || group.some(item => item.cycleEndDate !== r.cycleEndDate || item.currencyCode !== r.currencyCode
        || item.propertyId !== r.propertyId || item.tenantId !== r.tenantId));
    const flow = month(r.currencyCode, r.dueDate);
    if (invalidSplit || allocation?.kind === "unavailable") {
      if (!invalidSplit && allocation?.kind === "unavailable" && scope?.unitId
          && allocation.unitIds.length && !allocation.unitIds.includes(scope.unitId)) continue;
      warnings.add(r.leaseId ?? r.id);
      flow.income = null;
      continue;
    }
    if (flow.income === null) continue;
    flow.income += scope?.unitId && allocation
      ? minor(attributedAmount(allocation, r.expectedAmount, scope.unitId))
        - minor(attributedAmount(allocation, r.expectedAmount - r.outstandingAmount, scope.unitId))
      : minor(r.outstandingAmount);
  }
  const paid = new Set(payments.filter((p) => !p.reversed_on).map((p) => p.cost_entry_id + ":" + p.due_on));
  for (const c of state.costEntries) {
    if (
      c.status !== "active" ||
      c.recoveryType === "informational" ||
      (scope && scope.propertyId !== c.propertyId)
    )
      continue;
    const amount = costAmount(c, state, scope);
    if (!amount) continue;
    for (const date of costOccurrences(c, today, until)) {
      if (!paid.has(c.id + ":" + date)) month(c.currencyCode, date).expenses += amount;
    }
  }
  for (const loan of loans) {
    if (loan.status !== "active" || !loan.shares.some((s) => matches(s, scope))) continue;
    rows(loan.currency);
    const dues = loan.tracking === "scheduled" ? null : remainingPayments(loan, today);
    for (const d of loan.schedule) {
      if (!inside(d.dueDate)) continue;
      month(loan.currency, d.dueDate).repayments += duePortion(loan, d, dues?.get(d.dueDate) ?? d, scope);
    }
  }
  for (const list of byCurrency.values())
    for (const row of list) row.net = row.income === null ? null : row.income - row.expenses - row.repayments;
  return { byCurrency, warnings };
}
