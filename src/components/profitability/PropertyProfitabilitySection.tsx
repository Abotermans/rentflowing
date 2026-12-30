import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { ReturnReport } from "./ReturnReport";
import { Financing } from "@/components/loans/Financing";
import { percent, useReportPeriod } from "./reportDisplay";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/formatters";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { usePropertyProfitability, useProfitabilityInputs } from "@/hooks/use-profitability";
import { getUnitProfitability } from "@/lib/profitability";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { useBusinessNow } from "@/hooks/use-business-now";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { sortRows } from "@/hooks/use-table-sort";
import { detailLinkClass } from "@/lib/detailLinks";

export function PropertyProfitabilitySection({ propertyId }: { propertyId: string }) {
  const businessNow = useBusinessNow();
  const { t } = useSettings();
  const { properties, units } = useAppData();
  const property = properties.find(p => p.id === propertyId);
  const [expanded, setExpanded] = useState(false);
  const selection = useReportPeriod(propertyBusinessDateISO(property, businessNow));
  const { period } = selection;
  const p = usePropertyProfitability(propertyId, period);
  const inputs = useProfitabilityInputs();
  const propUnits = useMemo(() => units.filter(u => u.propertyId === propertyId), [units, propertyId]);
  const cur = p.currencyCode;
  const locale = property?.locale ?? "fr-FR";

  const unitRows = useMemo(() => propUnits.map(u => {
    const up = getUnitProfitability(u.id, inputs, property ?? null, period);
    return { unit: u, prof: up };
  }), [propUnits, inputs, property, period]);

  type SortKey = "unit" | "billed" | "collected" | "costs" | "taxes" | "recovered" | "noi" | "margin" | "recovery";
  const columns: { key: SortKey; label: string; extra?: boolean }[] = [
    { key: "unit", label: t("prof.table.unit") },
    { key: "noi", label: t("prof.table.result") },
    { key: "margin", label: t("prof.table.margin") },
    { key: "billed", label: t("prof.table.billedRent") },
    { key: "collected", label: t("prof.kpi.collectedRent") },
    { key: "costs", label: t("prof.costs.charges"), extra: true },
    { key: "taxes", label: t("prof.table.taxes"), extra: true },
    { key: "recovered", label: t("prof.table.recovered"), extra: true },
    { key: "recovery", label: t("prof.table.recovery"), extra: true },
  ];
  const visible = columns.filter(column => expanded || !column.extra);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "noi", dir: "desc" });
  const toggle = (key: SortKey) => setSort(prev => ({ key, dir: prev.key === key && prev.dir === "asc" ? "desc" : "asc" }));
  const sortedRows = useMemo(() => sortRows(unitRows, sort, (row, k) => {
    switch (k) {
      case "unit": return row.unit.unitCode;
      case "billed": return row.prof.revenue.billedRent;
      case "collected": return row.prof.revenue.receivedRent ?? -Infinity;
      case "costs": return row.prof.costs.directCharges + row.prof.costs.allocatedCharges;
      case "taxes": return row.prof.costs.directTaxes + row.prof.costs.allocatedTaxes;
      case "recovered": return row.prof.recovery.actualRecovered;
      case "noi": return row.prof.noi;
      case "margin": return row.prof.noiMargin ?? -Infinity;
      case "recovery": return row.prof.recovery.recoveryRatio ?? -Infinity;
    }
  }), [unitRows, sort]);

  return (
    <ReturnReport {...selection} scope="property" report={p} locale={locale}>
      <Financing key={propertyId} billed={p.revenue.billedRent} scope={{ propertyId }} currency={cur} period={period} noi={p.noi} />
      <section className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <h4 className="font-semibold">{t("prof.byUnit")} ({unitRows.length})</h4>
          <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
            <input type="checkbox" checked={expanded} onChange={event => {
              if (columns.find(column => column.key === sort.key)?.extra) setSort({ key: "noi", dir: "desc" });
              setExpanded(event.target.checked);
            }} />
            {t("prof.moreColumns")}
          </label>
        </div>
        <div className="min-w-0 overflow-hidden rounded-md border">
          <Table className="whitespace-nowrap">
            <TableHeader>
              <TableRow>
                {visible.map(column => (
                  <SortableTableHead<SortKey> key={column.key} sortKey={column.key} sort={sort} onSort={toggle}
                    align={column.key === "unit" ? "left" : "right"} className="px-2 text-xs sm:px-4">
                    {column.label}
                  </SortableTableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedRows.length === 0 && (
                <TableRow><TableCell colSpan={visible.length} className="text-center text-xs text-muted-foreground py-6">{t("prof.table.noUnits")}</TableCell></TableRow>
              )}
              {sortedRows.map(({ unit, prof }) => {
                const charges = prof.costs.directCharges + prof.costs.allocatedCharges;
                const taxes = prof.costs.directTaxes + prof.costs.allocatedTaxes;
                const unreliable = prof.currencyMismatches.length > 0
                  || prof.assignmentMismatchCount > 0 || prof.unitAttributionIssueCount > 0;
                return (
                  <TableRow key={unit.id}>
                    <TableCell className="whitespace-nowrap px-2 text-sm sm:px-4">
                      <Link to={`/units/${unit.id}`} className={detailLinkClass}>{unit.unitCode}</Link>
                    </TableCell>
                    {unreliable ? (
                      <TableCell colSpan={visible.length - 1} className="text-xs text-muted-foreground">
                        {t("prof.unitRowUnavailable")}
                      </TableCell>
                    ) : <>
                      <TableCell className={cn("px-2 text-right font-semibold sm:px-4", prof.noi < 0 && "text-destructive")}>
                        {formatCurrency(prof.noi, cur, locale)}
                      </TableCell>
                      <TableCell className="px-2 text-right sm:px-4">{percent(prof.noiMargin, locale)}</TableCell>
                      <TableCell className="text-right">{formatCurrency(prof.revenue.billedRent, cur, locale)}</TableCell>
                      <TableCell className="text-right">{prof.revenue.receivedRent == null ? t("advanceCycle.unknown")
                        : formatCurrency(prof.revenue.receivedRent, cur, locale)}</TableCell>
                      {expanded && <>
                        <TableCell className="text-right">{formatCurrency(charges, cur, locale)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(taxes, cur, locale)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(prof.recovery.actualRecovered, cur, locale)}</TableCell>
                        <TableCell className="text-right">{percent(prof.recovery.recoveryRatio, locale)}</TableCell>
                      </>}
                    </>}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>
    </ReturnReport>
  );
}
