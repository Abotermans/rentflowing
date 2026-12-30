import { useAppData } from "@/context/AppContext";
import { useUnitProfitability } from "@/hooks/use-profitability";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { useBusinessNow } from "@/hooks/use-business-now";
import { ReturnReport } from "./ReturnReport";
import { useReportPeriod } from "./reportDisplay";
import { isAllInclusive } from "@/lib/leasePricing";
import { Financing } from "@/components/loans/Financing";

export function UnitProfitabilitySection({ unitId }: { unitId: string }) {
  const businessNow = useBusinessNow();
  const { units, properties, getActiveLease } = useAppData();
  const unit = units.find(u => u.id === unitId);
  const property = unit ? properties.find(p => p.id === unit.propertyId) : null;
  const activeLease = getActiveLease(unitId);
  const isFlatRate = activeLease?.chargesBillingMode === "flat-rate";
  const allInclusive = !!activeLease && isAllInclusive(activeLease);

  const selection = useReportPeriod(propertyBusinessDateISO(property, businessNow));
  const report = useUnitProfitability(unitId, selection.period);

  return <ReturnReport {...selection} scope="unit" report={report} locale={property?.locale ?? "fr-FR"}
    flatRate={isFlatRate} allInclusive={allInclusive}>
    {property && <Financing key={unitId} billed={report.revenue.billedRent} scope={{ propertyId: property.id, unitId }} currency={report.currencyCode} period={selection.period} noi={report.noi} />}
  </ReturnReport>;
}
