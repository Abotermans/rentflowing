import { formatPercent } from "@/lib/formatters";
import { FormField } from "@/components/shared/FormField";
import { NoResults } from "@/components/shared/NoResults";
import { ListHeader } from "@/components/shared/ListHeader";
import { RecordTable } from "@/components/shared/RecordTable";
import { matchesRecord } from "@/lib/recordSearch";
import { useState, useMemo } from "react";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogHeader, DialogTitle, } from "@/components/ui/dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import { DeleteDialog } from "@/components/shared/DeleteDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Scale, Pencil, LockKeyhole } from "lucide-react";
import { AllocationRule, AllocationMethod, ALLOCATION_METHOD_LABELS, AllocationRuleUnitShare, MilliemeAllocationMode } from "@/types/costs";
import { DEFAULT_MILLIEME_KEY, getUnitMillieme } from "@/types";
import { useTableSort, sortRows } from "@/hooks/use-table-sort";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { usePagination } from "@/hooks/use-pagination";
import { TablePagination } from "@/components/common/TablePagination";
import type { TranslationKey } from "@/i18n/translations";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";
import { isUnitOccupiedOn } from "@/lib/occupancy";
import { useLocalTodayISO } from "@/hooks/use-local-today";

type FormData = Omit<AllocationRule, "id" | "createdAt" | "updatedAt">;

const emptyForm: FormData = {
  propertyId: "", name: "", method: "equal",
  applyOnlyToOccupiedUnits: false, includeUnavailableUnits: false, notes: "",
  shareKey: null, milliemeAllocationMode: "normalized",
};

export default function AllocationRules() {
  const {
    allocationRules, allocationRuleUnitShares, properties, units, leases, leaseUnitAssignments, costEntries,
    saveAllocationRuleWithSharesPersisted, deleteAllocationRule, getPropertyById,
  } = useAppData();
  const { t, locale: uiLocale } = useSettings();
  const canWrite = usePortfolioWriteAccess();
  const today = useLocalTodayISO();
  const { toast } = useToast();
  const methodLabel = (m: AllocationMethod) => t(`costs.methodOpt.${m}` as TranslationKey);

  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<AllocationRule | null>(null);
  const [form, setForm] = useState<FormData>({ ...emptyForm });
  const [unitShares, setUnitSharesLocal] = useState<Record<string, number>>({});
  const usedBy = editing ? costEntries.filter(entry => entry.allocationRuleId === editing.id).length : 0;
  const locked = usedBy > 0;

  type RSortKey = "name" | "property" | "method" | "occupied" | "unavailable";
  const { sort, toggle } = useTableSort<RSortKey>();

  const openAdd = () => {
    if (!canWrite) return;
    setEditing(null); setForm({ ...emptyForm }); setUnitSharesLocal({}); setSheetOpen(true);
  };
  const openEdit = (r: AllocationRule) => {
    if (!canWrite) return;
    setEditing(r);
    const { id, createdAt, updatedAt, ...rest } = r;
    setForm({ ...rest, milliemeAllocationMode: rest.milliemeAllocationMode ?? "normalized" });
    // Load existing shares
    const shares: Record<string, number> = {};
    allocationRuleUnitShares.filter(s => s.allocationRuleId === r.id).forEach(s => {
      shares[s.unitId] = s.percentageShare ?? 0;
    });
    setUnitSharesLocal(shares);
    setSheetOpen(true);
  };

  const propertyUnits = useMemo(() => {
    if (!form.propertyId) return [];
    return units.filter(u => u.propertyId === form.propertyId);
  }, [form.propertyId, units]);

  const selectedProperty = useMemo(
    () => properties.find(p => p.id === form.propertyId),
    [properties, form.propertyId],
  );
  const propertyKeys = selectedProperty?.milliemeKeys?.length
    ? selectedProperty.milliemeKeys
    : [DEFAULT_MILLIEME_KEY];
  const milliemeBase = selectedProperty?.milliemeBase ?? 1000;
  const absolute = form.milliemeAllocationMode === "absolute";

  const milliemePreview = useMemo(() => {
    if (form.method !== "millieme" || !form.propertyId) return null;
    const key = form.shareKey || DEFAULT_MILLIEME_KEY;
    let pool = propertyUnits;
    if (form.applyOnlyToOccupiedUnits) {
      pool = pool.filter(u => isUnitOccupiedOn(u.id, today, leases, leaseUnitAssignments));
    }
    if (!form.includeUnavailableUnits) pool = pool.filter(u => u.currentStatus !== "unavailable");
    const rows = pool.map(u => ({ unit: u, share: getUnitMillieme(u, key) }));
    const includedSum = rows.filter(r => r.share > 0).reduce((s, r) => s + r.share, 0);
    const allUnitsSum = propertyUnits.reduce((s, u) => s + getUnitMillieme(u, key), 0);
    const zeroCount = rows.filter(r => r.share === 0).length;
    const excludedShares = allUnitsSum - includedSum;
    const propertyOnly = (selectedProperty?.isPartiallyOwned ? allUnitsSum : milliemeBase) - includedSum;
    return { key, rows, includedSum, allUnitsSum, zeroCount, excludedShares, propertyOnly };
  }, [form.method, form.propertyId, form.shareKey, form.applyOnlyToOccupiedUnits, form.includeUnavailableUnits,
    propertyUnits, leases, leaseUnitAssignments, today, selectedProperty, milliemeBase]);

  const totalPct = useMemo(() => {
    return Object.values(unitShares).reduce((sum, v) => sum + (v || 0), 0);
  }, [unitShares]);

  const handleSave = async () => {
    if (!canWrite) return;
    if (!form.name.trim() || !form.propertyId) {
      toast({ title: t("common.validationError"), description: t("costs.validation.ruleRequired"), variant: "destructive" });
      return;
    }
    if (form.method === "manual-percentage" && Math.abs(totalPct - 100) > 0.01) {
      toast({ title: t("common.validationError"), description: t("costs.totalMustBe100"), variant: "destructive" });
      return;
    }
    if (form.method === "millieme" && !locked) {
      const key = form.shareKey || DEFAULT_MILLIEME_KEY;
      if (!propertyKeys.includes(key)) {
        toast({ title: t("common.validationError"), description: t("costs.milliemeKeyMissing"), variant: "destructive" });
        return;
      }
      if (!milliemePreview || (form.applyOnlyToOccupiedUnits
        ? milliemePreview.allUnitsSum <= 0
        : milliemePreview.includedSum <= 0)) {
        toast({ title: t("common.validationError"), description: t("costs.milliemeNoShares"), variant: "destructive" });
        return;
      }
    }

    try {
      const shares: Omit<AllocationRuleUnitShare, "id">[] = form.method === "manual-percentage"
        ? Object.entries(unitShares).map(([unitId, pct]) => ({
            allocationRuleId: editing?.id ?? "", unitId, percentageShare: pct,
            fixedAmountShare: null, coefficient: null,
          }))
        : [];
      const saved = await saveAllocationRuleWithSharesPersisted(editing ? { ...editing, ...form } : form, shares);
      toast({ title: editing ? t("common.updated") : t("common.added"), description: saved.name });
    } catch (err) {
      toast({ title: t("common.validationError"), description: err instanceof Error ? err.message : "Allocation rule could not be saved.", variant: "destructive" });
      return;
    }
    setSheetOpen(false);
  };

  const handleDelete = async (id: string) => {
    if (!canWrite) return;
    await deleteAllocationRule(id);
    toast({ title: t("common.deleted") });
  };

  const filtered = allocationRules.filter(r => {
    if (!matchesRecord(search, r.name, getPropertyById(r.propertyId)?.name)) return false;
    return true;
  });

  const sorted = sortRows(filtered, sort, (r, key) => {
    const prop = getPropertyById(r.propertyId);
    switch (key) {
      case "name": return r.name;
      case "property": return prop?.name ?? "";
      case "method": return methodLabel(r.method);
      case "occupied": return r.applyOnlyToOccupiedUnits ? 1 : 0;
      case "unavailable": return r.includeUnavailableUnits ? 1 : 0;
    }
  });

  const { pageItems, page, pageSize, setPage, setPageSize, total, totalPages, from, to } = usePagination(sorted);

  return (
    <div className="page-shell">
      <ListHeader title={t("costs.allocationRules")} description={t("costs.allocationRulesSubtitle")}
        search={search} onSearch={setSearch}
        action={t("costs.addRule")} onAdd={canWrite ? openAdd : undefined} />

      <Card>
        <CardContent className="p-0">
          {!filtered.length && allocationRules.length > 0 ? (
            <NoResults onReset={() => {
              setSearch("");
            }} />
          ) : filtered.length === 0 ? (
            <EmptyState icon={Scale} title={t("costs.noRules")} description={t("costs.noRulesDesc")} />
          ) : (
            <RecordTable summary={["name", "method", "property", "occupied"]}>
              <TableHeader>
                <TableRow>
                  <SortableTableHead sortKey="name" sort={sort} onSort={toggle}>{t("common.name")}</SortableTableHead>
                  <SortableTableHead sortKey="property" sort={sort} onSort={toggle}>{t("table.property")}</SortableTableHead>
                  <SortableTableHead sortKey="method" sort={sort} onSort={toggle}>{t("costs.method")}</SortableTableHead>
                  <SortableTableHead sortKey="occupied" sort={sort} onSort={toggle}>{t("costs.occupiedOnly")}</SortableTableHead>
                  <SortableTableHead sortKey="unavailable" sort={sort} onSort={toggle}>{t("costs.includeUnavailable")}</SortableTableHead>
                  {canWrite && <TableHead className="w-[80px]" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageItems.map(r => {
                  const prop = getPropertyById(r.propertyId);
                  return (
                    <TableRow key={r.id}>
                     <TableCell className="text-muted-foreground">{r.name}</TableCell>
                     <TableCell className="text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                     <TableCell className="text-muted-foreground">{methodLabel(r.method)}</TableCell>
                     <TableCell className="text-muted-foreground">{r.applyOnlyToOccupiedUnits ? t("common.yes") : t("common.no")}</TableCell>
                     <TableCell className="text-muted-foreground">{r.includeUnavailableUnits ? t("common.yes") : t("common.no")}</TableCell>
                      {canWrite && <TableCell>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" aria-label={t("costs.editRule")} onClick={() => openEdit(r)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <DeleteDialog
                            entityType="allocation-rule"
                            entityId={r.id}
                            entityLabel={r.name}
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

      {/* Sheet */}
      <Dialog open={canWrite && sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t("costs.editRule") : t("costs.addRule")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {locked && <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <LockKeyhole className="size-4" />
              {t("costs.entries")}: {usedBy}
              <Button type="button" className="ml-auto" variant="outline" size="sm"
                onClick={() => { setEditing(null); setForm({ ...form, name: "" }); }}>
                {t("costs.addRule")}
              </Button>
            </div>}
            <FormField label={t("table.property")} required>
              <Select disabled={locked} value={form.propertyId} onValueChange={v => { setForm({ ...form, propertyId: v }); setUnitSharesLocal({}); }}>
                <SelectTrigger><SelectValue placeholder={t("costs.selectProperty")} /></SelectTrigger>
                <SelectContent>
                  {properties.filter(p => p.status === "active").map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label={t("common.name")} required>
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label={t("costs.method")}>
              <Select disabled={locked} value={form.method} onValueChange={v => setForm({ ...form, method: v as AllocationMethod })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(ALLOCATION_METHOD_LABELS) as AllocationMethod[]).map(m => (
                    <SelectItem key={m} value={m}>{methodLabel(m)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            {form.method === "millieme" && form.propertyId && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t("costs.shareKey")}</Label>
                  <Select
                    disabled={locked}
                    value={form.shareKey || DEFAULT_MILLIEME_KEY}
                    onValueChange={v => setForm({ ...form, shareKey: v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {propertyKeys.map(k => (
                        <SelectItem key={k} value={k}>{k}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{t("costs.shareKeyHelp")}</p>
                </div>
                <div className="space-y-2">
                  <Label>{t("costs.milliemeAllocationMode")}</Label>
                  <Select
                    disabled={locked}
                    value={form.milliemeAllocationMode ?? "normalized"}
                    onValueChange={v => setForm({ ...form, milliemeAllocationMode: v as MilliemeAllocationMode })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normalized">{t("costs.milliemeMode.normalized")}</SelectItem>
                      <SelectItem value="absolute">{t("costs.milliemeMode.absolute")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {t((form.milliemeAllocationMode === "absolute" ? "costs.milliemeMode.absoluteHelp" : "costs.milliemeMode.normalizedHelp") as TranslationKey)}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3">
              <Switch disabled={locked} checked={form.applyOnlyToOccupiedUnits} onCheckedChange={v => setForm({ ...form, applyOnlyToOccupiedUnits: v })} />
              <Label>{t("costs.occupiedOnly")}</Label>
            </div>
            <div className="flex items-center gap-3">
              <Switch disabled={locked} checked={form.includeUnavailableUnits} onCheckedChange={v => setForm({ ...form, includeUnavailableUnits: v })} />
              <Label>{t("costs.includeUnavailable")}</Label>
            </div>
            <FormField label={t("common.notes")}>
              <Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} />
            </FormField>

            {/* Manual percentage shares */}
            {form.method === "manual-percentage" && form.propertyId && (
              <div className="space-y-3 border-t border-border pt-4">
                <Label className="text-base font-semibold">{t("costs.unitShares")}</Label>
                {propertyUnits.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {form.applyOnlyToOccupiedUnits ? t("costs.noOccupiedUnitsToday") : t("costs.noUnitsForProperty")}
                  </p>
                ) : (
                  <>
                    {propertyUnits.map(u => (
                      <div key={u.id} className="flex items-center gap-3">
                        <span className="text-sm flex-1 truncate">{u.unitLabel} ({u.unitCode})</span>
                        <Input
                          disabled={locked} type="number" min={0} max={100} step={0.01}
                          className="w-24 text-right"
                          value={unitShares[u.id] ?? ""}
                          onChange={e => setUnitSharesLocal({ ...unitShares, [u.id]: parseFloat(e.target.value) || 0 })}
                          placeholder="%"
                        />
                        <span className="text-xs text-muted-foreground w-4">%</span>
                      </div>
                    ))}
                    <div className={`text-sm font-medium ${Math.abs(totalPct - 100) > 0.01 ? "text-destructive" : "text-success"}`}>
                      {t("common.total")}: {formatPercent(totalPct / 100, uiLocale)} {Math.abs(totalPct - 100) > 0.01 && `— ${t("costs.totalMustBe100")}`}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Millième preview */}
            {form.method === "millieme" && form.propertyId && milliemePreview && (
              <div className="space-y-2 border-t border-border pt-4">
                <Label className="text-base font-semibold">{t("costs.milliemePreview")}</Label>
                {form.applyOnlyToOccupiedUnits && (
                  <p className="text-xs text-muted-foreground">{t("costs.occupiedPreviewDate")}</p>
                )}
                {milliemePreview.rows.length === 0 && !absolute ? (
                  <p className="text-sm text-muted-foreground">{t("costs.noUnitsForProperty")}</p>
                ) : (
                  <>
                    <div className="max-h-48 overflow-y-auto rounded border border-border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-xs h-8">{t("common.name")}</TableHead>
                            <TableHead className="text-xs h-8 text-right">{t("units.millieme")}</TableHead>
                            <TableHead className="text-xs h-8 text-right">{t(absolute ? "costs.invoiceShare" : "costs.normalizedShare")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {milliemePreview.rows.map(({ unit, share }) => (
                            <TableRow key={unit.id}>
                              <TableCell className="py-1.5 text-xs">{unit.unitLabel} ({unit.unitCode})</TableCell>
                              <TableCell className="py-1.5 text-xs text-right">{share || "—"}</TableCell>
                              <TableCell className="py-1.5 text-xs text-right text-muted-foreground">
                                {milliemePreview.includedSum > 0 && share > 0
                                  ? formatPercent(share / (absolute ? milliemeBase : milliemePreview.includedSum), uiLocale, 2)
                                  : "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                          {absolute && milliemePreview.propertyOnly > 0 && (
                            <TableRow>
                              <TableCell className="py-1.5 text-xs">{t("costs.propertyLevel")}</TableCell>
                              <TableCell className="py-1.5 text-xs text-right">{milliemePreview.propertyOnly}</TableCell>
                              <TableCell className="py-1.5 text-xs text-right">
                                {formatPercent(milliemePreview.propertyOnly / milliemeBase, uiLocale, 2)}
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="text-foreground">
                        {t("costs.milliemeSum")}: <span className="font-medium">{milliemePreview.includedSum}</span> / {milliemeBase}
                      </p>
                      {!absolute && Math.abs(milliemePreview.includedSum - milliemeBase) > 1 && (
                        <p className="text-warning">
                          {t("costs.milliemeBaseMismatch").replace("{sum}", String(milliemePreview.includedSum)).replace("{base}", String(milliemeBase))}
                        </p>
                      )}
                      {form.milliemeAllocationMode === "absolute" && (
                        <p className="text-muted-foreground">
                          {t("costs.milliemeAbsolutePreview")
                            .replace("{sum}", String(milliemePreview.includedSum))
                            .replace("{base}", String(milliemeBase))
                            .replace("{percent}", formatPercent(milliemePreview.includedSum / milliemeBase, uiLocale, 2))}
                        </p>
                      )}
                      {!absolute && milliemePreview.excludedShares > 0 && (
                        <p className="text-muted-foreground">
                          {t("costs.milliemeExcluded")
                            .replace("{count}", String(propertyUnits.length - milliemePreview.rows.length))
                            .replace("{shares}", String(milliemePreview.excludedShares))}
                        </p>
                      )}
                      {milliemePreview.zeroCount > 0 && (
                        <p className="text-muted-foreground">
                          {t("costs.milliemeMissing").replace("{count}", String(milliemePreview.zeroCount))}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSheetOpen(false)}>{t("action.cancel")}</Button>
            <Button onClick={handleSave}>{editing ? t("action.saveChanges") : t("action.create")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
