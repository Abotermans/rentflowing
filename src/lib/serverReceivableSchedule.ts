import type { Lease, LeaseUnitAssignment, Unit } from "../types/index.ts";
import type { LeaseAmendment, LeaseAmendmentChange } from "../types/amendments.ts";
import type { ReceivableItem } from "../types/receivables.ts";
import { generateLeaseReceivables, type GenerateResult } from "./leaseReceivables.ts";
import { validAmount } from "./leaseBillingTerms.ts";

type DatabaseRow = Record<string, unknown>;

function fromDatabaseRow<T>(row: DatabaseRow): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value,
  ])) as T;
}

export interface ServerScheduleInput {
  lease: DatabaseRow;
  assignments: DatabaseRow[];
  units: DatabaseRow[];
  amendments: DatabaseRow[];
  changes: DatabaseRow[];
  currencyCode: string;
  leadDays: number;
  businessDate: string;
  genId: (prefix: string) => string;
}

export function generateServerScheduleResult(input: ServerScheduleInput): GenerateResult {
  const lease = fromDatabaseRow<Lease>(input.lease);
  const assignments = input.assignments.map(row => fromDatabaseRow<LeaseUnitAssignment>(row));
  const units = input.units.map(row => fromDatabaseRow<Unit>(row));
  const amendments = input.amendments.map(row => fromDatabaseRow<LeaseAmendment>(row));
  const changes = input.changes.map(row => fromDatabaseRow<LeaseAmendmentChange>(row));
  const tenantIds = Array.isArray(lease.tenantIds) ? lease.tenantIds : [];
  lease.primaryTenantId = lease.billingTenantId || tenantIds[0] || "";
  lease.coTenantIds = tenantIds.filter(id => id !== lease.primaryTenantId);
  lease.unitId = assignments[0]?.unitId ?? "";
  lease.endDate = lease.endDate ?? "";

  if (!lease.primaryTenantId || assignments.length === 0) {
    return { receivables: [], unassignedCycleStarts: [], prepaymentReceipt: null, allocations: [] };
  }
  if (!Number.isInteger(lease.dueDayOfMonth) || lease.dueDayOfMonth < 1 || lease.dueDayOfMonth > 31
    || !Number.isInteger(lease.rentFormula) || lease.rentFormula < 1
    || !validAmount(input.lease.monthly_rent) || !validAmount(input.lease.monthly_charges)
    || !lease.startDate || (lease.endDate && lease.endDate < lease.startDate)) {
    throw new Error(`Lease ${lease.id} has invalid billing terms; check due day, formula, amounts, and dates.`);
  }
  return generateLeaseReceivables(lease, {
    currencyCode: input.currencyCode,
    genId: input.genId,
    today: input.businessDate,
    leadDays: input.leadDays,
    history: { assignments, units, amendments, amendmentChanges: changes },
  });
}

export function generateServerSchedule(input: ServerScheduleInput): ReceivableItem[] {
  return generateServerScheduleResult(input).receivables;
}

export function toServerReceivableRow(item: ReceivableItem, portfolioId: string): DatabaseRow {
  const row: DatabaseRow = { portfolio_id: portfolioId };
  for (const [key, value] of Object.entries(item)) {
    if (key === "createdAt" || key === "updatedAt" || value === undefined) continue;
    row[key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)] = value;
  }
  return row;
}
