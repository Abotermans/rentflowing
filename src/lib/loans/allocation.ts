import type { Property, Unit } from "@/types";
import { Decimal } from "../decimal";
import { assertCents, validDay } from "./schedule";

export interface Asset {
  propertyId: string;
  unitId: string | null;
}
export interface Share extends Asset {
  weight: number;
}
export interface Distribution {
  effectiveDate: string;
  shares: Share[];
}
export type DistributionMethod = "equal" | "surface" | "ownership" | "purchase" | "amount" | "percent";
type PropertyInput = Pick<Property, "id" | "portfolioId" | "currencyCode" | "measurementSystem">;
type UnitInput = Pick<Unit, "id" | "propertyId" | "surfaceArea" | "milliemeShares" | "milliemeBase">;
export const assetKey = (asset: Asset) => asset.propertyId + ":" + (asset.unitId ?? "");

function validateShares(shares: Share[]) {
  if (!shares.length || new Set(shares.map(assetKey)).size !== shares.length)
    throw new Error("invalidAssets");
  const whole = new Set(shares.filter((s) => s.unitId === null).map((s) => s.propertyId));
  for (const s of shares) {
    if (!s.propertyId || s.unitId === "" || (s.unitId && whole.has(s.propertyId))) throw new Error("overlap");
    if (!Number.isSafeInteger(s.weight) || s.weight <= 0) throw new Error("invalidWeight");
  }
}

// Freeze suggested weights at confirmation. Property changes never rebalance a loan.
export function proposeShares(
  assets: Asset[],
  method: DistributionMethod,
  context: {
    portfolioId: string;
    currency: string;
    opening: number;
    properties: PropertyInput[];
    units: UnitInput[];
    values?: Record<string, number>; // cents for price/amount, basis points for percent
  },
): Share[] {
  const { portfolioId, currency, opening, properties, units, values } = context;
  assertCents(opening);
  if (!portfolioId || !opening) throw new Error("invalidLoan");
  const shares = assets.map(({ propertyId, unitId }) => {
    const property = properties.find((p) => p.id === propertyId);
    if (!property || property.portfolioId !== portfolioId) throw new Error("invalidProperty");
    if (property.currencyCode !== currency) throw new Error("currencyMismatch");
    const unit = units.find((u) => u.id === unitId && u.propertyId === propertyId);
    if (unitId !== null && !unit) throw new Error("invalidUnit");
    let weight: number;
    switch (method) {
      case "equal":
        weight = 1;
        break;
      case "surface": {
        if (!unit?.surfaceArea) throw new Error("missingSurface");
        const sqm = new Decimal(unit.surfaceArea).times(
          property.measurementSystem === "imperial" ? "0.09290304" : 1,
        );
        weight = sqm.times(10000).toDecimalPlaces(0).toNumber();
        break;
      }
      case "ownership": {
        if (!unit?.milliemeShares?.general) throw new Error("missingShare");
        if (propertyId !== assets[0].propertyId) throw new Error("differentBuildings");
        weight = new Decimal(unit.milliemeShares.general).times(10000).toNumber();
        break;
      }
      case "amount":
      case "purchase":
      case "percent":
        weight = values?.[assetKey({ propertyId, unitId })] ?? 0;
        break;
      default:
        throw new Error("invalidMethod");
    }
    return { propertyId, unitId, weight };
  });
  validateShares(shares);
  if (method === "amount" || method === "percent") {
    const total = shares.reduce((sum, s) => sum + s.weight, 0);
    if (total !== (method === "amount" ? opening : 10000)) throw new Error("allocationMismatch");
  }
  return shares;
}

// Largest remainder in integer cents, stable even when table order changes.
export function distribute(amount: number, shares: Share[]) {
  assertCents(amount);
  validateShares(shares);
  const denominator = shares.reduce((sum, s) => sum + BigInt(s.weight), 0n);
  const rows = shares.map((s) => {
    const numerator = BigInt(amount) * BigInt(s.weight);
    return { key: assetKey(s), cents: Number(numerator / denominator), remainder: numerator % denominator };
  });
  const remaining = amount - rows.reduce((sum, row) => sum + row.cents, 0);
  const priority = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? (a.key < b.key ? -1 : 1) : a.remainder > b.remainder ? -1 : 1,
  );
  for (let i = 0; i < remaining; i++) priority[i].cents++;
  return new Map(rows.map((row) => [row.key, row.cents]));
}

export function allocationOn(history: Distribution[], date: string) {
  if (!validDay(date)) throw new Error("invalidDates");
  const seen = new Set<string>();
  let current: Distribution | undefined;
  for (const entry of history) {
    if (!validDay(entry.effectiveDate) || seen.has(entry.effectiveDate)) throw new Error("invalidDates");
    seen.add(entry.effectiveDate);
    if (entry.effectiveDate <= date && (!current || current.effectiveDate < entry.effectiveDate))
      current = entry;
  }
  if (!current) throw new Error("missingDistribution");
  validateShares(current.shares);
  return current.shares;
}
