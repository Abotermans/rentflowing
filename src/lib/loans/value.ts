import { assertCents, validDay } from "./schedule";
import type { Scope } from "./report";
export interface AssetValue {
  id: string;
  property_id: string;
  unit_id: string | null;
  currency: string;
  effective_date: string;
  valuation: number;
  purchase: number | null;
  acquired: string | null;
  equity: number | null;
  registration: number;
  notary: number;
  renovation: number;
}
export function latestValue(history: AssetValue[], scope: Scope, date: string) {
  return history
    .filter(
      (s) =>
        s.property_id === scope.propertyId &&
        s.unit_id === (scope.unitId ?? null) &&
        s.effective_date <= date,
    )
    .sort((a, b) => b.effective_date.localeCompare(a.effective_date))[0];
}
export function investment(value: AssetValue, debt: number, noi: number, periodStart: string) {
  if (!validDay(value.effective_date) || !value.valuation) throw Error("invalidValue");
  for (const amount of [
    value.valuation,
    value.purchase,
    value.equity,
    value.registration,
    value.notary,
    value.renovation,
    debt,
  ])
    if (amount !== null) assertCents(amount);
  const invested = value.purchase
    ? value.purchase + value.registration + value.notary + value.renovation
    : null;
  if (invested !== null) assertCents(invested);
  return {
    netValue: value.valuation - debt,
    ltv: debt / value.valuation,
    invested,
    periodYield: invested && value.acquired && value.acquired <= periodStart ? noi / invested : null,
  };
}
