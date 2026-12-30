import { CostEntry, AllocationRule, AllocationRuleUnitShare, CostAllocationResult } from "@/types/costs";
import { Property, Unit, Lease, LeaseUnitAssignment, DEFAULT_MILLIEME_KEY, getUnitMillieme } from "@/types";
import { getEffectivePropertyCostAmount, roundMoney, savedCostBasis } from "@/lib/propertyOwnership";
import { Decimal } from "./decimal.ts";
import { getCostRecognitionWindow } from "@/lib/costRecognition";
import { splitCostRecovery } from "@/lib/costRecovery";
import { isUnitOccupiedOn } from "@/lib/occupancy";
import { distributeMoneyByWeights } from "@/lib/money";

type OccupancyContext = {
  leases: readonly Lease[];
  assignments: readonly LeaseUnitAssignment[];
};

// Manual weights normalize across eligible units; absolute shares keep their
// original denominator. Break tied remainders by unit ID as in the SQL guard.
function shareAmounts(invoice: number, rows: { unitId: string; share: number }[], absoluteBase?: number) {
  const base = absoluteBase ?? rows.reduce((sum, row) => sum.plus(row.share), new Decimal(0));
  const cents = new Decimal(roundMoney(invoice)).times(100);
  const quotas = rows.map(({ share }) => cents.times(share).div(base));
  const parts = quotas.map(q => q.toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber());
  const total = quotas.reduce((sum, q) => sum.plus(q), new Decimal(0))
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  const extra = total - parts.reduce((sum, part) => sum + part, 0);
  const order = quotas.map((q, i) => ({ i, fraction: q.minus(parts[i]), id: rows[i].unitId }))
    .sort((a, b) => b.fraction.comparedTo(a.fraction) || a.id.localeCompare(b.id));
  for (const { i } of order.slice(0, extra)) parts[i]++;
  return parts.map(part => part / 100);
}

export function computeAllocations(
  costEntry: CostEntry,
  rule: AllocationRule,
  allUnits: Unit[],
  unitShares?: AllocationRuleUnitShare[],
  property?: Property | null,
  occupancy?: OccupancyContext,
): Omit<CostAllocationResult, "id" | "createdAt" | "updatedAt">[] {
  const basis = savedCostBasis(costEntry);
  const recognitionWindow = getCostRecognitionWindow(costEntry);
  if (basis) {
    const rows = Object.entries(basis.unitCents).map(([unitId, cents]) => ({
      costEntryId: costEntry.id, propertyId: costEntry.propertyId, unitId, allocatedAmount: cents / 100,
      recoveryType: costEntry.recoveryType, ...splitCostRecovery(cents / 100, costEntry.recoveryType, costEntry.recoverablePercentage),
      periodStart: recognitionWindow.start, periodEnd: recognitionWindow.end,
    }));
    return balanceRecovery(costEntry, rows);
  }

  // Filter units for this property
  let units = allUnits.filter(u => u.propertyId === rule.propertyId);

  // Apply occupied-only filter
  if (rule.applyOnlyToOccupiedUnits) {
    if (!occupancy) {
      throw new Error("Occupied-only cost allocation requires lease assignments and leases.");
    }
    units = units.filter(u => isUnitOccupiedOn(u.id, costEntry.startDate, occupancy.leases, occupancy.assignments));
  }

  // Exclude unavailable unless explicitly included
  if (!rule.includeUnavailableUnits) {
    units = units.filter(u => u.currentStatus !== "unavailable");
  }

  if (units.length === 0) return [];

  const amount = getEffectivePropertyCostAmount(costEntry, property, allUnits, rule);
  const results: Omit<CostAllocationResult, "id" | "createdAt" | "updatedAt">[] = [];

  switch (rule.method) {
    case "equal": {
      const amounts = distributeMoneyByWeights(amount, units.map(() => 1));
      units.forEach((unit, i) => {
        const unitShare = amounts[i];
        const split = splitCostRecovery(unitShare, costEntry.recoveryType, costEntry.recoverablePercentage);
        results.push({
          costEntryId: costEntry.id,
          propertyId: costEntry.propertyId,
          unitId: unit.id,
          allocatedAmount: unitShare,
          recoveryType: costEntry.recoveryType,
          ...split,
          periodStart: recognitionWindow.start,
          periodEnd: recognitionWindow.end,
        });
      });
      break;
    }

    case "surface-area": {
      const unitsWithArea = units.filter(u => u.surfaceArea && u.surfaceArea > 0);
      if (unitsWithArea.length === 0) return [];
      const amounts = distributeMoneyByWeights(amount, unitsWithArea.map(u => u.surfaceArea ?? 0));
      unitsWithArea.forEach((unit, i) => {
        const unitShare = amounts[i];
        const split = splitCostRecovery(unitShare, costEntry.recoveryType, costEntry.recoverablePercentage);
        results.push({
          costEntryId: costEntry.id,
          propertyId: costEntry.propertyId,
          unitId: unit.id,
          allocatedAmount: unitShare,
          recoveryType: costEntry.recoveryType,
          ...split,
          periodStart: recognitionWindow.start,
          periodEnd: recognitionWindow.end,
        });
      });
      break;
    }

    case "manual-percentage": {
      if (!unitShares || unitShares.length === 0) return [];
      const eligibleUnitIds = new Set(units.map(unit => unit.id));
      const shares = unitShares.filter(s => s.allocationRuleId === rule.id && eligibleUnitIds.has(s.unitId) && (s.percentageShare ?? 0) > 0);
      const amounts = shareAmounts(amount, shares.map(s => ({ unitId: s.unitId, share: s.percentageShare ?? 0 })));
      shares.forEach((share, i) => {
        const unitAmount = amounts[i];
        const split = splitCostRecovery(unitAmount, costEntry.recoveryType, costEntry.recoverablePercentage);
        results.push({
          costEntryId: costEntry.id,
          propertyId: costEntry.propertyId,
          unitId: share.unitId,
          allocatedAmount: unitAmount,
          recoveryType: costEntry.recoveryType,
          ...split,
          periodStart: recognitionWindow.start,
          periodEnd: recognitionWindow.end,
        });
      });
      break;
    }

    case "millieme": {
      const key = (rule.shareKey ?? DEFAULT_MILLIEME_KEY) || DEFAULT_MILLIEME_KEY;
      const unitsWithShare = units
        .map(u => ({ unitId: u.id, share: getUnitMillieme(u, key) }))
        .filter(x => x.share > 0);
      if (unitsWithShare.length === 0) return [];
      const amounts = rule.milliemeAllocationMode === "absolute"
        ? shareAmounts(costEntry.amount, unitsWithShare, property?.milliemeBase ?? 1000)
        : distributeMoneyByWeights(amount, unitsWithShare.map(({ share }) => share));
      unitsWithShare.forEach(({ unitId }, i) => {
        const unitShare = amounts[i];
        const split = splitCostRecovery(unitShare, costEntry.recoveryType, costEntry.recoverablePercentage);
        results.push({
          costEntryId: costEntry.id,
          propertyId: costEntry.propertyId,
          unitId,
          allocatedAmount: unitShare,
          recoveryType: costEntry.recoveryType,
          ...split,
          periodStart: recognitionWindow.start,
          periodEnd: recognitionWindow.end,
        });
      });
      break;
    }
  }

  return balanceRecovery(costEntry, results);
}

function balanceRecovery(costEntry: CostEntry, results: Omit<CostAllocationResult, "id" | "createdAt" | "updatedAt">[]) {
  if (costEntry.recoveryType === "partially-recoverable") {
    const allocatedTotal = results.reduce((sum, result) => sum + result.allocatedAmount, 0);
    const recoverableTotal = splitCostRecovery(allocatedTotal, costEntry.recoveryType, costEntry.recoverablePercentage).recoverableAmount;
    // JSON object order on reload need not match the original unit order.
    const ordered = [...results].sort((a, b) => a.unitId.localeCompare(b.unitId));
    const recoverableShares = distributeMoneyByWeights(recoverableTotal, ordered.map(result => Math.abs(result.allocatedAmount)));
    ordered.forEach((result, index) => {
      result.recoverableAmount = recoverableShares[index] ?? 0;
      result.ownerBurdenAmount = roundMoney(result.allocatedAmount - result.recoverableAmount);
    });
  }

  return results;
}
