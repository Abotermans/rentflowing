import type { Property } from "@/types";
import type { ReceivableItem } from "@/types/receivables";
import type { Period, ProfitabilityInputs, RecoverySummary } from "@/lib/profitability";
import { attributedAmount, getReceivableUnitAttribution, splitReceivableAmount } from "@/lib/receivableUnitAttribution";
import { getLeaseOccupancyEndDate } from "@/lib/occupancy";
import { getEffectivePropertyCostAmount } from "@/lib/propertyOwnership";
import { recognizeCostAmountForPeriod } from "@/lib/costRecognition";
import { periodCostSplits } from "@/lib/costPeriodSplits";
import { splitCostRecovery } from "@/lib/costRecovery";
import { distributeMoneyByWeights, roundMoney } from "@/lib/money";

interface SettlementInputs {
  inputs: ProfitabilityInputs;
  win: Period;
  propertyId: string;
  property?: Property | null;
  unitId?: string;
  charges: ReceivableItem[];
  collected: Map<string, number>;
  totalCost: number;
}

type Amounts = Map<string | null, number>;
function add(amounts: Amounts, id: string | null, amount: number) {
  amounts.set(id, roundMoney((amounts.get(id) ?? 0) + amount));
}
function total(amounts: Amounts) {
  return roundMoney([...amounts.values()].reduce((sum, amount) => sum + amount, 0));
}
function portion(amounts: Amounts, amount: number, unitId?: string) {
  if (!unitId) return amount;
  if (!amount || !amounts.has(unitId)) return 0;
  const ids = [...amounts.keys()].sort();
  return distributeMoneyByWeights(amount, ids.map(id => amounts.get(id)!))[ids.indexOf(unitId)] ?? 0;
}

function occupancyWindows(inputs: ProfitabilityInputs, propertyId: string, win: Period, charges: ReceivableItem[]) {
  const windows = new Map<string, (Period & { leaseId: string })[]>();
  for (const lease of inputs.leases) {
    if ((lease.propertyId && lease.propertyId !== propertyId)
      || lease.lifecycleStage === "draft" || lease.lifecycleStage === "pending-signature") continue;
    const assignments = inputs.assignments.filter(a => a.leaseId === lease.id);
    for (const a of assignments.length ? assignments : [lease]) {
      const start = [win.start, lease.startDate || win.start, a.startDate || win.start].sort()[2];
      const end = [win.end, getLeaseOccupancyEndDate(lease) ?? win.end, a.endDate ?? win.end].sort()[0];
      if (start > end) continue;
      const list = windows.get(a.unitId) ?? [];
      list.push({ leaseId: lease.id, start, end });
      windows.set(a.unitId, list);
    }
  }
  // Some historical imports retain the lease ID on the bill but have no
  // lease row. Use this link only when there is no competing tenant.
  const legacy = new Map<string, Set<string>>();
  const known = new Set(inputs.leases.map(lease => lease.id));
  for (const charge of charges) {
    if (!charge.unitId || !charge.leaseId || windows.has(charge.unitId)) continue;
    const ids = legacy.get(charge.unitId) ?? new Set<string>();
    ids.add(charge.leaseId);
    legacy.set(charge.unitId, ids);
  }
  for (const [id, ids] of legacy) {
    const [leaseId] = ids;
    if (ids.size === 1 && !known.has(leaseId)) windows.set(id, [{ ...win, leaseId }]);
  }
  return windows;
}

/** Settlement is per lease and currency. A joint lease can recover an
 * ancillary unit's cost even when its provisions are billed on the main unit. */
export function scopedRecovery({ inputs, win, propertyId, property, unitId, charges, collected, totalCost }: SettlementInputs): RecoverySummary {
  const scopes = new Map<string, { receipts: Amounts; expenses: Amounts }>();
  function scope(currency: string, leaseId: string | null, id: string | null) {
    const key = leaseId ? `${currency}:lease:${leaseId}` : `${currency}:unit:${id}`;
    const group = scopes.get(key) ?? { receipts: new Map(), expenses: new Map() };
    scopes.set(key, group);
    return group;
  }
  const currency = property?.currencyCode ?? "EUR";
  let billed = 0;
  for (const charge of charges) {
    const attribution = getReceivableUnitAttribution(charge, inputs);
    billed += unitId ? attributedAmount(attribution, charge.expectedAmount, unitId) : charge.expectedAmount;
    const paid = collected.get(charge.id) ?? 0;
    const group = scope(charge.currencyCode || currency, charge.leaseId, charge.unitId);
    if (attribution.kind === "split") {
      const parts = splitReceivableAmount(attribution, paid);
      attribution.shares.forEach((s, i) => add(group.receipts, s.unitId, parts[i]));
    } else {
      add(group.receipts, attribution.kind === "direct" ? attribution.unitId : null, paid);
    }
  }

  const windows = occupancyWindows(inputs, propertyId, win, charges);
  for (const cost of inputs.costEntries) {
    if (cost.propertyId !== propertyId || cost.status !== "active" ||
      cost.recoveryType === "informational" || cost.recoveryType === "owner-only") continue;
    const code = cost.currencyCode || currency;
    const rows = cost.unitId ? [] : inputs.costAllocations.filter(a => a.costEntryId === cost.id && a.propertyId === propertyId);
    const rule = inputs.allocationRules?.find(r => r.id === cost.allocationRuleId && r.propertyId === propertyId);
    const owned = getEffectivePropertyCostAmount(cost, property, inputs.units, rule, rows);
    if (!cost.unitId && !rows.length) {
      // A rule with no eligible units leaves only the owner's remainder.
      if (cost.allocationRuleId) continue;
      const split = splitCostRecovery(owned, cost.recoveryType, cost.recoverablePercentage);
      add(scope(code, null, null).expenses, null, recognizeCostAmountForPeriod(cost, split.recoverableAmount, win));
      continue;
    }
    const byUnit: Amounts = new Map();
    for (const line of periodCostSplits(cost, rows, win)) add(byUnit, line.unitId, line.proRatedRecoverable);
    // Stale pre-validation allocations must not create recovery above the invoice.
    const allocated = total(byUnit);
    const budget = Math.min(allocated, recognizeCostAmountForPeriod(cost, owned, win));
    for (const id of byUnit.keys()) {
      if (!id) continue;
      let remaining = budget === allocated ? byUnit.get(id)! : portion(byUnit, budget, id);
      for (const interval of windows.get(id) ?? []) {
        if (remaining <= 0) break;
        const amount = interval.start === win.start && interval.end === win.end ? remaining
          : Math.min(remaining, roundMoney(periodCostSplits(cost, rows, interval)
            .reduce((sum, line) => sum + (line.unitId === id ? line.proRatedRecoverable : 0), 0)));
        add(scope(code, interval.leaseId, id).expenses, id, amount);
        remaining = roundMoney(remaining - amount);
      }
      if (remaining > 0) add(scope(code, null, id).expenses, id, remaining);
    }
  }

  let paid = 0, eligible = 0, recovered = 0, surplus = 0;
  for (const { receipts, expenses } of scopes.values()) {
    const received = total(receipts);
    const due = total(expenses);
    const applied = Math.min(received, due);
    paid += unitId ? receipts.get(unitId) ?? 0 : received;
    eligible += unitId ? expenses.get(unitId) ?? 0 : due;
    recovered += portion(expenses, applied, unitId);
    surplus += portion(receipts, roundMoney(received - applied), unitId);
  }
  const actualRecoverable = roundMoney(eligible);
  const actualRecovered = roundMoney(recovered);
  return {
    provisionsBilled: roundMoney(billed), provisionsCollected: roundMoney(paid),
    actualRecoverable, actualRecovered, provisionsSurplus: roundMoney(surplus),
    ownerBorne: roundMoney(totalCost - actualRecovered),
    regularizationDelta: roundMoney(actualRecoverable - billed),
    recoveryRatio: actualRecoverable > 0 ? roundMoney(actualRecovered / actualRecoverable * 100) / 100 : null,
  };
}
