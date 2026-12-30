import type { IntegrityState } from "../integrity/types";
import type { CostEntry } from "@/types/costs";
import { getEffectivePropertyCostAmount } from "../propertyOwnership";
import { attributedAmount, getReceivableUnitAttribution } from "../receivableUnitAttribution";
import type { Loan } from "./ledger";
import { financeReport, type Scope } from "./report";
import { paymentDate, validDay } from "./schedule";
import { roundMoney } from "../money";
import { costOccurrenceOffsets } from "../costRecognition";

export interface CostPayment {
  id: string;
  cost_entry_id: string;
  property_id: string;
  currency: string;
  paid_on: string;
  due_on: string;
  amount: number;
  unit_amounts: Record<string, number>;
  reversed_on: string | null;
}

export function costOccurrences(c: CostEntry, start: string, end: string) {
  if (!validDay(c.startDate) || end < c.startDate) return [];
  return costOccurrenceOffsets(c, { start, end }).map(offset => paymentDate(c.startDate, offset));
}
export const minor = (value: number) => Math.round(roundMoney(value) * 100);
export function costAmount(entry: CostEntry, state: IntegrityState, scope?: Scope) {
  if (scope && scope.propertyId !== entry.propertyId) return 0;
  if (scope?.unitId) {
    if (entry.unitId) return entry.unitId === scope.unitId ? minor(entry.amount) : 0;
    return state.costAllocationResults
      .filter((a) => a.costEntryId === entry.id && (!a.propertyId || a.propertyId === entry.propertyId) && a.unitId === scope.unitId)
      .reduce((sum, a) => sum + minor(a.allocatedAmount), 0);
  }
  return minor(
    getEffectivePropertyCostAmount(
      entry,
      state.properties.find((p) => p.id === entry.propertyId),
      state.units,
      state.allocationRules?.find(rule => rule.id === entry.allocationRuleId && rule.propertyId === entry.propertyId),
      state.costAllocationResults,
    ),
  );
}

export function recordedCash(
  state: IntegrityState,
  loans: Loan[],
  payments: CostPayment[],
  currency: string,
  start: string,
  end: string,
  scope?: Scope,
) {
  const inRange = (date: string | null) => !!date && date >= start && date <= end;
  const receipts = new Map(
    state.cashReceipts
      .filter(
        (r) =>
          r.currencyCode === currency &&
          r.paymentDate && r.paymentDate <= end &&
          !["reversed", "refunded", "exception"].includes(r.status),
      )
      .map((r) => [r.id, r]),
  );
  const items = new Map(
    state.receivableItems
      .filter(
        (i) =>
          i.status !== "cancelled" &&
          i.currencyCode === currency &&
          (!scope || i.propertyId === scope.propertyId) &&
          ["rent", "charges", "charges-adjustment", "late-fee", "repair-recharge"].includes(i.itemType),
      )
      .map((i) => [i.id, i]),
  );
  const context = { ...state, assignments: state.leaseUnitAssignments, receivables: state.receivableItems };
  let income = 0,
    expenses = 0;
  const warnings = new Set<string>();
  let unassignedIncome = 0;
  const sums = new Map<string, { prior: number; current: number }>();
  for (const a of state.allocations) {
    const receipt = receipts.get(a.cashReceiptId);
    if (!receipt || a.allocationType === "write-off" || !items.has(a.receivableItemId)) continue;
    const sum = sums.get(a.receivableItemId) ?? { prior: 0, current: 0 };
    if (receipt.paymentDate < start) sum.prior += minor(a.allocatedAmount);
    else sum.current += minor(a.allocatedAmount);
    sums.set(a.receivableItemId, sum);
  }
  for (const [id, { prior, current }] of sums) {
    const item = items.get(id);
    if (!item || !current) continue;
    const attribution = getReceivableUnitAttribution(item, context);
    if (!scope?.unitId) {
      income += current;
      if (attribution.kind === "unavailable" || (attribution.kind === "direct" && !attribution.unitId))
        unassignedIncome += current;
    } else if (attribution.kind === "unavailable") {
      if (!attribution.unitIds.length || attribution.unitIds.includes(scope.unitId))
        warnings.add(item.leaseId ?? item.id);
    } else {
      // Split cumulative receipt balances, not the selected window: adjacent periods must add up.
      income += minor(attributedAmount(attribution, (prior + current) / 100, scope.unitId))
        - minor(attributedAmount(attribution, prior / 100, scope.unitId));
    }
  }
  for (const p of payments) {
    if (p.currency !== currency || (scope && p.property_id !== scope.propertyId)) continue;
    const amount = scope?.unitId ? (p.unit_amounts[scope.unitId] ?? 0) : p.amount;
    expenses += amount * (Number(inRange(p.paid_on)) - Number(inRange(p.reversed_on)));
  }
  const debt = financeReport(
    loans.filter((l) => l.currency === currency),
    start,
    end,
    scope,
  );
  const { principal, interest, fees, insurance } = debt.actual;
  const repayments = debt.incomplete ? null : principal + interest + fees + insurance;
  return {
    income: warnings.size ? null : income,
    net: warnings.size || repayments === null ? null : income - expenses - repayments,
    unassignedIncome, warnings, expenses, repayments, estimated: debt.estimated,
  };
}
