import type { Lease, LeaseUnitAssignment, Unit } from "../types/index.ts";
import type { LeaseAmendment, LeaseAmendmentChange } from "../types/amendments.ts";
import { getRentFormulaSegmentStart } from "./leaseCycles.ts";
import { getAmendmentChanges, getLeaseAmendments, leaseForBillingCycle } from "./amendments.ts";
import { indexationBillingError } from "./leaseBillingCoverage.ts";

export interface BillingHistory {
  assignments: readonly LeaseUnitAssignment[];
  units: readonly Unit[];
  amendments: readonly LeaseAmendment[];
  amendmentChanges: readonly LeaseAmendmentChange[];
}

export const validAmount = (value: unknown) => (typeof value === "number"
  || (typeof value === "string" && value.trim().length > 0))
  && Number.isFinite(Number(value)) && Number(value) >= 0;

export function resolveBillingHistory(lease: Lease, today: string, history: BillingHistory) {
  const { assignments, units, amendments, amendmentChanges: changes } = history;
  const segmentStart = getRentFormulaSegmentStart(lease, today, amendments, changes);
  const appliedAmendments = amendments
    .filter(amendment => amendment.leaseId === lease.id
      && (amendment.status === "active" || amendment.status === "ended" || amendment.status === "terminated")
      && amendment.effectiveDate <= today);
  const appliedIds = new Set(appliedAmendments.map(amendment => amendment.id));
  const appliedChanges = changes.filter(change => appliedIds.has(change.amendmentId));
  for (const change of appliedChanges) {
    if (change.fieldName === "baseMonthlyRentTotal" || change.fieldName === "baseMonthlyChargesTotal") {
      if (!validAmount(change.oldValue) || !validAmount(change.newValue)) {
        throw new Error(`Historical ${change.fieldName} terms are missing from an applied amendment.`);
      }
    }
    if (change.fieldName !== "indexationSettings") continue;
    // Early snapshots omitted the optional cap and rounding mode. Only use
    // their defaults when neither side records a change to the setting.
    const required = ["indexationEnabled", "indexationBaseDate", "indexationBaseIndex", "indexationCurrentIndex"];
    for (const key of ["indexationCapPercent", "indexationRoundingMode"] as const) {
      const fallback = key === "indexationCapPercent" ? null : "nearest-cent";
      if ((lease[key] ?? fallback) !== fallback || [change.oldValue, change.newValue].some(
        value => Object.prototype.hasOwnProperty.call(value ?? {}, key),
      )) required.push(key);
    }
    const validSnapshot = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
      && required.every(key => Object.prototype.hasOwnProperty.call(value, key))
      && typeof (value as Partial<Lease>).indexationEnabled === "boolean";
    if (!validSnapshot(change.oldValue) || !validSnapshot(change.newValue)) {
      throw new Error("Historical indexation terms are missing from an applied amendment.");
    }
  }
  const orderedChanges = getLeaseAmendments(lease.id, appliedAmendments)
    .flatMap(amendment => getAmendmentChanges(amendment.id, appliedChanges));
  const firstRentChange = orderedChanges.find(change => ["unitAssignments", "unitRentShare", "baseMonthlyRentTotal"].includes(change.fieldName));
  const firstChargesChange = orderedChanges.find(change => ["unitAssignments", "unitChargesShare", "baseMonthlyChargesTotal"].includes(change.fieldName));
  const hasRecordedBase = (amendmentId: string | undefined, fieldName: string) =>
    orderedChanges.some(change => change.amendmentId === amendmentId
      && change.fieldName === fieldName && validAmount(change.oldValue));
  if (firstRentChange && !hasRecordedBase(firstRentChange.amendmentId, "baseMonthlyRentTotal")
    && assignments.some(assignment => !validAmount(assignment.rentShare))) {
    throw new Error(`Lease ${lease.id} has missing unit rent shares; historical rent cannot be reconstructed.`);
  }
  if (firstChargesChange && !hasRecordedBase(firstChargesChange.amendmentId, "baseMonthlyChargesTotal")
    && assignments.some(assignment => !validAmount(assignment.chargesShare))) {
    throw new Error(`Lease ${lease.id} has missing unit charges shares; historical charges cannot be reconstructed.`);
  }
  const termState = {
    leases: [lease], units, leaseUnitAssignments: assignments,
    amendments: appliedAmendments, amendmentChanges: appliedChanges,
  };
  return {
    segmentStart,
    leaseForCycle(start: string, due: string) {
      const terms = appliedAmendments.length ? leaseForBillingCycle(lease, start, due, termState) : lease;
      const error = indexationBillingError(terms, start);
      if (error) throw new Error(error);
      return terms;
    },
  };
}
