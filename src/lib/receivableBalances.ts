import type { ReceivableItem } from "@/types/receivables";
import { isReceivableOutstanding } from "@/types/receivables";
import { sumMoneyByCurrency } from "@/lib/money";
import type { Lease, Property, Tenant } from "@/types";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";

type BalanceItem = Pick<ReceivableItem, "status" | "outstandingAmount" | "dueDate" | "currencyCode">;

// Ageing includes contested debt. Keep its disputed status and never imply it is allocatable.
export function isPastDue(item: BalanceItem, today: string) {
  return isReceivableOutstanding(item) && item.dueDate < today;
}

export function overdueAccounts(
  items: readonly ReceivableItem[],
  tenants: readonly Tenant[],
  leases: readonly Lease[],
  properties: readonly Property[],
  instant: Date,
) {
  const tenantById = new Map(tenants.map(tenant => [tenant.id, tenant]));
  const leaseById = new Map(leases.map(lease => [lease.id, lease]));
  const propertyById = new Map(properties.map(property => [property.id, property]));
  const today = new Map(properties.map(prop => [prop.id, propertyBusinessDateISO(prop, instant)]));
  const fallback = propertyBusinessDateISO(undefined, instant);
  const accounts = new Map<string, ReceivableItem[]>();
  for (const item of items) {
    if (!isReceivableOutstanding(item)) continue;
    const key = JSON.stringify([item.tenantId, item.leaseId, item.propertyId]);
    const rows = accounts.get(key) ?? [];
    rows.push(item);
    accounts.set(key, rows);
  }
  return [...accounts].flatMap(([key, rows]) => {
    const first = rows[0];
    const day = today.get(first.propertyId) ?? fallback;
    const overdue = rows.filter(item => isPastDue(item, day));
    if (!overdue.length) return [];
    const totals = (entries: ReceivableItem[]) => sumMoneyByCurrency(entries.map(item => ({
      amount: item.outstandingAmount, currencyCode: item.currencyCode,
    })));
    return [{
      key,
      tenant: first.tenantId ? tenantById.get(first.tenantId) : undefined,
      lease: first.leaseId ? leaseById.get(first.leaseId) : undefined,
      prop: propertyById.get(first.propertyId),
      oldest: overdue.reduce((day, r) => r.dueDate < day ? r.dueDate : day, day),
      overdueGroups: totals(overdue),
      disputedGroups: totals(overdue.filter(row => row.status === "disputed")),
      outstandingGroups: totals(rows),
    }];
  }).sort((a, b) => a.oldest.localeCompare(b.oldest) || a.key.localeCompare(b.key));
}

export function groupReceivableBalances<T extends BalanceItem>(
  items: readonly T[],
  todayForItem: (item: T) => string,
) {
  const open = items.filter(isReceivableOutstanding);
  return {
    outstanding: sumMoneyByCurrency(open.map(item => ({ amount: item.outstandingAmount, currencyCode: item.currencyCode }))),
    overdue: sumMoneyByCurrency(open.filter(item => item.dueDate < todayForItem(item))
      .map(item => ({ amount: item.outstandingAmount, currencyCode: item.currencyCode }))),
  };
}
