import { formatPercent } from "@/lib/formatters";
import { NoResults } from "@/components/shared/NoResults";
import { ListHeader } from "@/components/shared/ListHeader";
import { RecordTable } from "@/components/shared/RecordTable";
import { matchesRecord } from "@/lib/recordSearch";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MultiSelectFilter } from "@/components/ui/multi-select-filter";
import { PROPERTY_ICON, COST_NATURE_ICONS, RECOVERY_TYPE_ICONS } from "@/lib/filterIcons";
import { Tag, Shield, Banknote } from "lucide-react";
import { CostPaymentDialog } from "@/components/costs/CostPaymentDialog";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteDialog } from "@/components/shared/DeleteDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Receipt, Pencil, Trash2 } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/formatters";
import {
  CostEntry, CostFrequency, CostNature, RecoveryType, CostEntryStatus,
  COST_NATURE_LABELS, RECOVERY_TYPE_LABELS,
} from "@/types/costs";
import { useTableSort, sortRows } from "@/hooks/use-table-sort";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { usePagination } from "@/hooks/use-pagination";
import { TablePagination } from "@/components/common/TablePagination";
import type { TranslationKey } from "@/i18n/translations";
import { CostEntryDialog } from "@/components/costs/CostEntryDialog";
import { costOwnershipKey, getEffectivePropertyCostAmount, getManagedOwnershipShare, savedCostBasis } from "@/lib/propertyOwnership";
import { defaultPeriod } from "@/lib/profitability";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { useBusinessNow } from "@/hooks/use-business-now";
import { recognizeCostAmountForPeriod } from "@/lib/costRecognition";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";
import { usePortfolio } from "@/context/PortfolioContext";

export default function CostEntries() {
  const businessNow = useBusinessNow();
  const {
    loading: dataLoading, costEntries, properties, units, costCategories, deleteCostEntry,
    getPropertyById, getUnitById, getCostCategoryById, getAllocationRuleById,
  } = useAppData();
  const { t, locale } = useSettings();
  const canWrite = usePortfolioWriteAccess();
  const { loading: portfolioLoading } = usePortfolio();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const natureLabel = (n: CostNature) => t(`costs.nature.${n}` as TranslationKey);
  const recoveryLabel = (r: RecoveryType) => t(`costs.recovery.${r}` as TranslationKey);
  const frequencyLabel = (f: CostFrequency) => t(`costs.frequency.${f}` as TranslationKey);

  const [search, setSearch] = useState("");
  const [filterProperty, setFilterProperty] = useState<string[]>([]);
  const [filterNature, setFilterNature] = useState<string[]>([]);
  const [filterRecovery, setFilterRecovery] = useState<string[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<CostEntry | null>(null);
  const [paying, setPaying] = useState("");

  type ESortKey = "label" | "category" | "nature" | "property" | "unit" | "frequency" | "amount" | "recovery" | "period" | "status";
  const { sort, toggle } = useTableSort<ESortKey>();

  const openAdd = () => {
    if (!canWrite) return;
    if (properties.length === 0) {
      toast({ title: t("common.validationError"), description: t("costs.createPropertyFirst"), variant: "destructive" });
      navigate("/properties");
      return;
    }
    if (costCategories.length === 0) {
      toast({ title: t("common.validationError"), description: t("costs.createCategoryFirst"), variant: "destructive" });
      navigate("/costs/categories");
      return;
    }
    setEditing(null);
    setSheetOpen(true);
  };
  const openEdit = (e: CostEntry) => { if (!canWrite) return; setEditing(e); setSheetOpen(true); };

  useEffect(() => {
    if (portfolioLoading || dataLoading) return;
    const editId = searchParams.get("edit");
    if (editId) {
      const entry = costEntries.find(e => e.id === editId);
      if (entry && canWrite) openEdit(entry);
      const next = new URLSearchParams(searchParams);
      next.delete("edit");
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canWrite, costEntries, dataLoading, portfolioLoading, searchParams, setSearchParams]);

  const handleDelete = async (id: string) => {
    if (!canWrite) return;
    await deleteCostEntry(id);
    toast({ title: t("common.deleted") });
  };

  const filtered = costEntries.filter(e => {
    if (!matchesRecord(search, e.label, e.vendorName, getPropertyById(e.propertyId)?.name)) return false;
    if (filterProperty.length > 0 && !filterProperty.includes(e.propertyId)) return false;
    if (filterNature.length > 0) {
      const cat = getCostCategoryById(e.categoryId);
      if (!cat || !filterNature.includes(cat.nature)) return false;
    }
    if (filterRecovery.length > 0 && !filterRecovery.includes(e.recoveryType)) return false;
    return true;
  });

  const sorted = sortRows(filtered, sort, (e, key) => {
    const cat = getCostCategoryById(e.categoryId);
    const prop = getPropertyById(e.propertyId);
    const unit = e.unitId ? getUnitById(e.unitId) : null;
    switch (key) {
      case "label": return e.label;
      case "category": return cat?.name ?? "";
      case "nature": return e.isTax ? "tax" : "charge";
      case "property": return prop?.name ?? "";
      case "unit": return unit?.unitLabel ?? "";
      case "frequency": return frequencyLabel(e.frequency);
      case "amount": return e.amount;
      case "recovery": return recoveryLabel(e.recoveryType);
      case "period": return e.startDate;
      case "status": return e.status || "active";
    }
  });

  const { pageItems, page, pageSize, setPage, setPageSize, total, totalPages, from, to } = usePagination(sorted);

  return (
    <div className="page-shell">
      <ListHeader title={t("costs.entries")} description={t("costs.entriesSubtitle")}
        search={search} onSearch={setSearch}
        action={t("costs.addEntry")} onAdd={canWrite ? openAdd : undefined} />

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-end">
        <MultiSelectFilter
          label={t("filter.property")}
          icon={PROPERTY_ICON}
          values={filterProperty}
          onChange={setFilterProperty}
          options={properties.map(p => ({ value: p.id, label: p.name, icon: PROPERTY_ICON }))}
        />
        <MultiSelectFilter
          label={t("costs.nature")}
          icon={Tag}
          values={filterNature}
          onChange={setFilterNature}
          options={(Object.keys(COST_NATURE_LABELS) as CostNature[]).map(n => ({
            value: n, label: natureLabel(n), icon: COST_NATURE_ICONS[n],
          }))}
        />
        <MultiSelectFilter
          label={t("costs.recoveryType")}
          icon={Shield}
          values={filterRecovery}
          onChange={setFilterRecovery}
          options={(Object.keys(RECOVERY_TYPE_LABELS) as RecoveryType[]).map(r => ({
            value: r, label: recoveryLabel(r), icon: RECOVERY_TYPE_ICONS[r],
          }))}
        />
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {!filtered.length && costEntries.length > 0 ? (
            <NoResults onReset={() => {
              setSearch("");
              setFilterProperty([]);
              setFilterNature([]);
              setFilterRecovery([]);
            }} />
          ) : filtered.length === 0 ? (
            <EmptyState icon={Receipt} title={t("costs.noEntries")} description={t("costs.noEntriesDesc")} />
          ) : (
            <RecordTable summary={["label", "status", "property", "amount"]}>
              <TableHeader>
                <TableRow>
                  <SortableTableHead sortKey="label" sort={sort} onSort={toggle}>{t("costs.label")}</SortableTableHead>
                  <SortableTableHead sortKey="category" sort={sort} onSort={toggle}>{t("table.category")}</SortableTableHead>
                  <SortableTableHead sortKey="nature" sort={sort} onSort={toggle}>{t("costs.nature")}</SortableTableHead>
                  <SortableTableHead sortKey="property" sort={sort} onSort={toggle}>{t("table.property")}</SortableTableHead>
                  <SortableTableHead sortKey="unit" sort={sort} onSort={toggle}>{t("table.unit")}</SortableTableHead>
                  <SortableTableHead sortKey="frequency" sort={sort} onSort={toggle}>{t("costs.frequency")}</SortableTableHead>
                  <SortableTableHead sortKey="amount" sort={sort} onSort={toggle} align="right">{t("costs.amount")}</SortableTableHead>
                  <SortableTableHead sortKey="recovery" sort={sort} onSort={toggle}>{t("costs.recoveryType")}</SortableTableHead>
                  <SortableTableHead sortKey="period" sort={sort} onSort={toggle}>{t("costs.period")}</SortableTableHead>
                  <SortableTableHead sortKey="status" sort={sort} onSort={toggle}>{t("filter.status")}</SortableTableHead>
                  {canWrite && <TableHead className="w-[80px]" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageItems.map(e => {
                  const cat = getCostCategoryById(e.categoryId);
                  const prop = getPropertyById(e.propertyId);
                  const rule = e.allocationRuleId ? getAllocationRuleById(e.allocationRuleId) : undefined;
                  const basis = savedCostBasis(e);
                  const unit = e.unitId ? getUnitById(e.unitId) : null;
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="text-muted-foreground">{e.label}</TableCell>
                      <TableCell className="text-muted-foreground">{cat?.name ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{natureLabel(e.isTax ? "tax" : "charge")}</TableCell>
                      <TableCell className="text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{unit ? unit.unitLabel : t("costs.propertyLevel")}</TableCell>
                      <TableCell className="text-muted-foreground">{frequencyLabel(e.frequency)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        <div className="flex flex-col items-end">
                          <span>{formatCurrency(e.amount, e.currencyCode, prop?.locale ?? locale)}</span>
                          {e.recognitionMode === "amortized" && (
                            <span className="text-xs text-muted-foreground">
                              {t("costs.recognizedLast12Months")}: {formatCurrency(recognizeCostAmountForPeriod(
                                e, getEffectivePropertyCostAmount(e, prop, units, rule),
                                defaultPeriod(propertyBusinessDateISO(
                                  properties.find(property => property.id === e.propertyId), businessNow,
                                )),
                              ), e.currencyCode, prop?.locale ?? locale)}
                            </span>
                          )}
                          {!e.unitId && prop && (basis?.partial ?? prop.isPartiallyOwned) && (
                            <span className="text-xs text-muted-foreground">
                              {t("costs.partialOwnershipListNote").replace(
                                "{percent}",
                                formatPercent(basis ? (basis.base && basis.ownedShares != null
                                  ? basis.ownedShares / basis.base : basis.ownerCents / basis.invoiceCents) :
                                  getManagedOwnershipShare(prop, units, prop.id, costOwnershipKey(rule)).ratio, locale, 2),
                              )}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {recoveryLabel(e.recoveryType)}{e.recoveryType === "partially-recoverable" ? ` (${e.recoverablePercentage ?? 50}%)` : ""}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {e.recognitionMode === "amortized" && e.amortizationStartDate && e.amortizationEndDate
                          ? `${formatDate(e.startDate)} · ${t("costRecognition.amortized")} ${formatDate(e.amortizationStartDate)} – ${formatDate(e.amortizationEndDate)}`
                          : `${formatDate(e.startDate)} – ${e.endDate ? formatDate(e.endDate) : "—"}`}
                      </TableCell>
                      <TableCell><StatusBadge status={(e.status || "active") as CostEntryStatus} /></TableCell>
                      {canWrite && <TableCell>
                        <div className="flex gap-1">
                          {["active","closed"].includes(e.status)&&e.recoveryType!=="informational"&&<Button
                            variant="ghost" size="icon" onClick={()=>setPaying(e.id)}
                            title={locale==="fr"?"Décaissements":"Cost payments"} aria-label={(locale==="fr"?"Décaissements : ":"Cost payments: ")+e.label}>
                            <Banknote className="size-4"/>
                          </Button>}
                          <Button variant="ghost" size="icon" aria-label={`Edit ${e.label}`} title={`Edit ${e.label}`} onClick={() => openEdit(e)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <DeleteDialog
                            entityType="cost-entry"
                            entityId={e.id}
                            entityLabel={e.label}
                            onDelete={handleDelete}
                          />
                        </div>
                      </TableCell>}
                    </TableRow>
                  );
                })}
              </TableBody>
            </RecordTable>
          )}
          {filtered.length > 0 && (
            <TablePagination page={page} pageSize={pageSize} total={total} totalPages={totalPages} from={from} to={to} onPageChange={setPage} onPageSizeChange={setPageSize} />
          )}
        </CardContent>
      </Card>

      <CostEntryDialog open={canWrite && sheetOpen} onOpenChange={setSheetOpen} editing={editing} />
      {canWrite && paying && <CostPaymentDialog entryId={paying} onClose={()=>setPaying("")}/>}
    </div>
  );
}
