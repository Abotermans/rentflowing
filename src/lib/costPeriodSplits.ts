import type { CostAllocationResult, CostEntry } from "@/types/costs";
import type { Period } from "@/lib/profitability";
import { costPeriods, recurringMonths } from "@/lib/costRecognition";
import { splitCostRecovery } from "@/lib/costRecovery";
import { prorateMoney, roundMoney } from "@/lib/money";

type Share = Pick<CostAllocationResult, "unitId" | "allocatedAmount" | "recoverableAmount" | "ownerBurdenAmount">;

export function costShares(cost: CostEntry, allocations: readonly CostAllocationResult[]): Share[] {
  if (cost.unitId) {
    return [{
      unitId: cost.unitId, allocatedAmount: cost.amount,
      ...splitCostRecovery(cost.amount, cost.recoveryType, cost.recoverablePercentage),
    }];
  }
  return allocations.filter(a => a.costEntryId === cost.id && a.propertyId === cost.propertyId)
    .sort((a, b) => a.unitId.localeCompare(b.unitId));
}

// Split cumulative cents, not the period delta. Each successive split takes
// a proportion of the remaining cents. Both sides are monotone as time
// advances, unlike largest-remainder apportionment over three or more units.
function splitCumulative(amount: number, shares: readonly Share[], field: "recoverableAmount" | "ownerBurdenAmount", total: number) {
  return shares.map(share => {
    const part = total > 0 ? prorateMoney(amount, share[field], total) : 0;
    amount = roundMoney(amount - part);
    total = roundMoney(total - share[field]);
    return part;
  });
}

function cumulative(shares: readonly Share[], days: number, totalDays: number) {
  if (days === 0) return shares.map(() => ({ allocated: 0, recoverable: 0 }));
  if (days === totalDays) return shares.map(s => ({ allocated: s.allocatedAmount, recoverable: s.recoverableAmount }));
  const total = roundMoney(shares.reduce((sum, s) => sum + s.allocatedAmount, 0));
  const tenant = roundMoney(shares.reduce((sum, s) => sum + s.recoverableAmount, 0));
  const recognized = prorateMoney(total, days, totalDays);
  const recovered = total > 0 ? prorateMoney(recognized, tenant, total) : 0;
  const recoveries = splitCumulative(recovered, shares, "recoverableAmount", tenant);
  const burdens = splitCumulative(roundMoney(recognized - recovered), shares, "ownerBurdenAmount", roundMoney(total - tenant));
  return recoveries.map((recoverable, i) => ({ allocated: roundMoney(recoverable + burdens[i]), recoverable }));
}

const day = (date: string) => Date.parse(date) / 86_400_000;

/** Saved allocation rows are a per-invoice template. Include all siblings
 * before intersecting with an individual unit's occupancy or report window. */
export function periodCostSplits(cost: CostEntry, allocations: readonly CostAllocationResult[], period: Period, settlement = false) {
  const shares = costShares(cost, allocations);
  if (!shares.length || cost.status !== "active" || cost.recoveryType === "informational") return [];
  const saved = !cost.unitId && settlement && !recurringMonths(cost) && cost.recognitionMode !== "amortized"
    ? allocations.find(a => a.costEntryId === cost.id && a.propertyId === cost.propertyId) : undefined;
  const schedule = saved ? {
    ...cost, startDate: saved.periodStart ?? cost.startDate, endDate: saved.periodEnd ?? cost.endDate,
  } : cost;
  return costPeriods(schedule, period, settlement).flatMap(window => {
    const totalDays = day(window.end) - day(window.start) + 1;
    const from = Math.max(0, day(period.start) - day(window.start));
    const through = Math.min(totalDays, day(period.end) - day(window.start) + 1);
    const before = cumulative(shares, from, totalDays);
    const after = cumulative(shares, through, totalDays);
    return shares.map((share, index) => {
      const proRatedAllocated = roundMoney(after[index].allocated - before[index].allocated);
      const proRatedRecoverable = roundMoney(after[index].recoverable - before[index].recoverable);
      return {
        ...share, costPeriodStart: window.start, costPeriodEnd: window.end,
        totalDays, overlapDays: through - from, proRataFactor: (through - from) / totalDays,
        proRatedAllocated, proRatedRecoverable,
        proRatedOwnerBurden: roundMoney(proRatedAllocated - proRatedRecoverable),
      };
    });
  });
}
