import { X } from "lucide-react";
import { DateInput } from "@/components/shared/DateInput";
import { FormField } from "@/components/shared/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSettings } from "@/context/SettingsContext";
import { formatCurrency, getCurrencySymbol } from "@/lib/formatters";
import type { Property, Unit } from "@/types";

export type UnitRow = {
  unitId: string;
  rentShare: number;
  chargesShare: number;
  startDate: string;
  endDate: string | null;
};

interface Props {
  rows: UnitRow[];
  units: Unit[];
  property?: Property;
  allInclusive: boolean;
  showErrors?: boolean;
  onUpdate: (index: number, patch: Partial<UnitRow>) => void;
  onRemove: (index: number) => void;
}

export function LeaseUnitFields({ rows, units, property, allInclusive, showErrors, onUpdate, onRemove }: Props) {
  const { t } = useSettings();
  const money = (amount: number) => formatCurrency(amount, property?.currencyCode, property?.locale);
  const selectedIds = new Set(rows.map(row => row.unitId));
  const required = t("common.mandatoryField");
  const totals = rows.reduce((sum, row) => ({
    rent: sum.rent + row.rentShare,
    charges: sum.charges + (allInclusive ? 0 : row.chargesShare),
  }), { rent: 0, charges: 0 });

  return (
    <div className="divide-y border-y">
      {rows.map((row, index) => {
        const unit = units.find(u => u.id === row.unitId);
        const invalidDates = row.startDate && row.endDate && row.endDate < row.startDate;
        const amountField = (field: "rentShare" | "chargesShare", label: string) => (
          <FormField label={label} error={row[field] < 0 ? t("units.nonNegative") : undefined}>
            <div className="relative">
              <Input type="number" min={0} step="any" inputMode="decimal" value={row[field]}
                onChange={event => onUpdate(index, { [field]: Number(event.target.value) || 0 })}
                className="pr-8 text-right tabular-nums" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                {property && getCurrencySymbol(property.currencyCode)}
              </span>
            </div>
          </FormField>
        );

        return (
          <fieldset key={index} aria-label={t("leases.col.unit") + " " + (index + 1)}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_auto_auto]">
            <FormField label={t("leases.col.unit")} required error={showErrors && !row.unitId ? required : undefined}>
              <Select value={row.unitId} onValueChange={unitId => onUpdate(index, { unitId })}>
                <SelectTrigger title={unit && `${unit.unitCode} — ${unit.unitLabel}`}>
                  <SelectValue placeholder={t("leases.selectUnit")} />
                </SelectTrigger>
                <SelectContent>
                  {units.filter(u => u.id === row.unitId || !selectedIds.has(u.id)).map(u => (
                    <SelectItem key={u.id} value={u.id}>{u.unitCode} — {u.unitLabel}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="col-span-full grid gap-3 min-[410px]:grid-cols-2 lg:col-span-1">
              <FormField label={t("leases.col.start")} required error={showErrors && !row.startDate ? required : undefined}>
                <DateInput value={row.startDate} max={row.endDate ?? undefined}
                  aria-invalid={!!showErrors && !row.startDate} onChange={startDate => onUpdate(index, { startDate })} />
              </FormField>
              <FormField label={t("leases.col.end")} error={invalidDates ? t("validation.dates.endBeforeStart") : undefined}>
                <DateInput value={row.endDate} min={row.startDate || undefined}
                  aria-invalid={!!invalidDates} onChange={endDate => onUpdate(index, { endDate: endDate || null })} />
              </FormField>
            </div>
            <div className={`col-span-full grid gap-3 lg:col-span-1 ${allInclusive ? "" : "grid-cols-2"}`}>
              {amountField("rentShare", t("leases.monthlyRent"))}
              {!allInclusive && amountField("chargesShare", t("leases.monthlyCharges"))}
            </div>
            <div className="col-span-full flex items-center justify-between gap-1.5 text-sm font-medium lg:col-span-1 lg:flex-col lg:items-end">
              <span>{t("leases.units.total")}</span>
              <span className="flex items-center tabular-nums lg:h-10">{money(row.rentShare + (allInclusive ? 0 : row.chargesShare))}</span>
            </div>
            <Button type="button" variant="ghost" size="icon"
              className="col-start-2 row-start-1 mt-7 text-muted-foreground hover:text-destructive lg:col-auto lg:row-auto"
              aria-label={t("leases.removeUnit") + ": " + (unit?.unitCode ?? index + 1)}
              title={t("leases.removeUnit")} onClick={() => onRemove(index)}>
              <X className="h-4 w-4" />
            </Button>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-baseline justify-between gap-2 bg-muted/50 px-3 py-2.5 text-sm tabular-nums">
        <span className="font-medium">{t("leases.units.grandTotal")}</span>
        {!allInclusive && <span className="text-xs text-muted-foreground">{t("leases.col.rentShare")} {money(totals.rent)} + {t("leases.col.chargesShare")} {money(totals.charges)}</span>}
        <strong>{money(totals.rent + totals.charges)}</strong>
      </div>
    </div>
  );
}
