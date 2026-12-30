import { formatPercent } from "@/lib/formatters";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { useMemo, useState } from "react";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { addCalendarDaysISO } from "@/lib/calendarToday";
import { useBusinessNow } from "@/hooks/use-business-now";
import { Link } from "react-router-dom";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/hooks/use-toast";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DateInput } from "@/components/shared/DateInput";
import { Trash2, Calculator, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate } from "@/lib/formatters";
import type { Lease } from "@/types";
import type { ReconciliationResolution } from "@/types/chargesReconciliation";
import { suggestResolution, computeLeaseCostOverview, findOverlappingReconciliation, type ReconciliationWindow } from "@/lib/chargesReconciliation";
import { isAllInclusive } from "@/lib/leasePricing";
import { detailLinkClass } from "@/lib/detailLinks";
import { saveFailure } from "@/lib/saveFailure";

interface Props { lease: Lease; currency: string; locale: string; }

export function ChargesReconciliationSection({ lease, currency, locale }: Props) {
  const businessNow = useBusinessNow();
  const { t, locale: uiLocale } = useSettings();
  const { toast } = useToast();
  const canWrite = usePortfolioWriteAccess();
  const {
    getChargesReconciliationsByLease,
    previewChargesReconciliation,
    applyChargesReconciliation,
    deleteChargesReconciliation,
    retryLoad,
    loading,
    leaseUnitAssignments,
    units,
    costAllocationResults,
    costEntries,
    properties,
    receivableItems,
  } = useAppData();

  const mode = lease.chargesBillingMode ?? "provision-reconciled";
  const allInclusive = isAllInclusive(lease);
  const history = getChargesReconciliationsByLease(lease.id);
  const remainingCredit = new Map(receivableItems
    .filter(item => item.leaseId === lease.id && item.itemType === "charges-adjustment" && item.expectedAmount < 0)
    .map(item => [item.id, formatCurrency(Math.abs(item.outstandingAmount), item.currencyCode, locale)]));
  const [sectionOpen, setSectionOpen] = useState(true);
  const property = properties.find(candidate => candidate.id === lease.propertyId);
  const today = propertyBusinessDateISO(property, businessNow);
  const lastEnd = history[0]?.periodEnd ?? null;
  const defaultStart = lastEnd ? addCalendarDaysISO(lastEnd, 1) : lease.startDate;

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [remoteOverlap, setRemoteOverlap] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(today);
  const [choice, setChoice] = useState<ReconciliationResolution | null>(null);
  const [notes, setNotes] = useState("");

  const window: ReconciliationWindow = { start, end };
  const overlappingPeriod = start && end && start <= end
    ? findOverlappingReconciliation({ start, end }, history)
    : undefined;
  const periodError = open && start && end
    ? end < start
      ? t("validation.dates.periodEndBeforeStart")
      : overlappingPeriod
        ? t("reconciliation.periodOverlaps")
            .replace("{start}", formatDate(overlappingPeriod.periodStart, locale))
            .replace("{end}", formatDate(overlappingPeriod.periodEnd, locale))
        : null
    : null;
  const breakdown = useMemo(() => {
    if (!open) return null;
    if (!start || !end || end < start || overlappingPeriod) return null;
    return previewChargesReconciliation(lease.id, { start, end });
  }, [open, start, end, lease.id, overlappingPeriod, previewChargesReconciliation]);
  const suggested = suggestResolution(breakdown?.delta ?? 0);
  const resolution = choice === "none" || (choice === "refund" && suggested === "carry-forward")
    ? choice : suggested;

  const overview = useMemo(
    () => computeLeaseCostOverview(lease, leaseUnitAssignments, units, costAllocationResults, costEntries),
    [lease, leaseUnitAssignments, units, costAllocationResults, costEntries],
  );

  const overviewCard = (
    <div className="space-y-2">
      <Label className="text-xs">{t("reconciliation.overview.title")}</Label>
      <div className="rounded border overflow-hidden">
        <Table className="[&_th]:px-2 [&_td]:px-2">
          <TableHeader>
            <TableRow className="h-8">
              <TableHead className="h-8 text-xs">{t("reconciliation.col.cost")}</TableHead>
              <TableHead className="h-8 text-xs">{t("reconciliation.overview.col.unit")}</TableHead>
              <TableHead className="h-8 text-xs">{t("reconciliation.col.period")}</TableHead>
              <TableHead className="h-8 text-xs">{t("reconciliation.overview.col.bearer")}</TableHead>
              <TableHead className="h-8 text-xs text-right">{t("reconciliation.overview.col.totalAmount")}</TableHead>
              <TableHead className="h-8 text-xs text-right">{t("reconciliation.col.full")}</TableHead>
              <TableHead className="h-8 text-xs text-right">{t("reconciliation.col.overlap")}</TableHead>
              <TableHead className="h-8 text-xs text-right">{t("reconciliation.col.prorated")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {overview.lines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-xs text-muted-foreground text-center py-3">
                  {t("reconciliation.overview.empty")}
                </TableCell>
              </TableRow>
            ) : overview.lines.map((l, idx) => (
              <TableRow key={`${l.costEntryId}-${l.unitId}-${idx}`} className="h-8">
                <TableCell className="text-xs">
                  <Link to={`/costs/entries?edit=${l.costEntryId}`} className={detailLinkClass}>
                    {l.costLabel}
                  </Link>
                </TableCell>
                <TableCell className="text-xs">
                  <div className="flex items-center gap-1">
                    <span>{l.unitLabel}</span>
                    {l.addedByAmendment && (
                      <span className="text-[10px] text-primary border border-primary/30 rounded px-1 py-0">
                        {t("reconciliation.overview.addedByAmendment")}
                      </span>
                    )}
                    {l.removedByAmendment && (
                      <span className="text-[10px] text-muted-foreground border border-border rounded px-1 py-0">
                        {t("reconciliation.overview.removedByAmendment")}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-xs">{formatDate(l.costPeriodStart, locale)} → {formatDate(l.costPeriodEnd, locale)}</TableCell>
                <TableCell className="text-xs">
                  {l.recoveryType === "owner-only" && t("reconciliation.overview.bearer.ownerOnly" as never)}
                  {l.recoveryType === "tenant-recoverable" && t("reconciliation.overview.bearer.tenantOnly" as never)}
                  {l.recoveryType === "partially-recoverable" && `${t("reconciliation.overview.bearer.mix" as never)} (${l.recoverablePercentage}%)`}
                  {l.recoveryType === "informational" && t("reconciliation.overview.bearer.informational" as never)}
                </TableCell>
                <TableCell className="text-xs text-right">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">
                        {formatCurrency(l.allocatedAmount, currency, locale)}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="max-w-sm p-3 text-xs space-y-2">
                      <div className="font-medium text-sm border-b pb-1.5">{l.costLabel}</div>
                      <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                        <span className="text-muted-foreground">{t("reconciliation.overview.tip.fullCost")}</span>
                        <span className="text-right tabular-nums">{formatCurrency(l.costFullAmount, currency, locale)}</span>
                        <span className="text-muted-foreground">{t("reconciliation.overview.tip.unitShare")} ({l.unitLabel})</span>
                        <span className="text-right tabular-nums">
                          {l.costFullAmount > 0 ? formatPercent(l.allocatedAmount / l.costFullAmount, uiLocale, 1) : "—"}
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_auto] gap-x-3 border-t pt-1.5">
                        <span className="font-medium">{t("reconciliation.overview.col.totalAmount")}</span>
                        <span className="text-right font-semibold tabular-nums">{formatCurrency(l.allocatedAmount, currency, locale)}</span>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TableCell>
                <TableCell className="text-xs text-right">
                  {l.recoveryType === "owner-only" ? (
                    "—"
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">
                          {formatCurrency(l.recoverableAmount, currency, locale)}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="left" className="max-w-sm p-3 text-xs space-y-2">
                        <div className="font-medium text-sm border-b pb-1.5">{l.costLabel}</div>
                        <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                          <span className="text-muted-foreground">{t("reconciliation.overview.col.totalAmount")}</span>
                          <span className="text-right tabular-nums">{formatCurrency(l.allocatedAmount, currency, locale)}</span>
                          <span className="text-muted-foreground">{t("reconciliation.overview.tip.recovery")}</span>
                          <span className="text-right">{t(`reconciliation.overview.tip.recoveryType.${l.recoveryType}` as never)}</span>
                          <span className="text-muted-foreground">{t("reconciliation.overview.tip.recoverable")}</span>
                          <span className="text-right tabular-nums">
                            {l.allocatedAmount > 0 ? formatPercent(l.recoverableAmount / l.allocatedAmount, uiLocale, 0) : "—"}
                          </span>
                        </div>
                        <div className="grid grid-cols-[1fr_auto] gap-x-3 border-t pt-1.5">
                          <span className="font-medium">{t("reconciliation.col.full")}</span>
                          <span className="text-right font-semibold tabular-nums">{formatCurrency(l.recoverableAmount, currency, locale)}</span>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
                <TableCell className="text-xs text-right">
                  {l.recoveryType === "owner-only" ? "—" : (
                    <>
                      {l.overlapDays}/{l.totalDays} {t("amendments.noticeUnit.days" as never)} ({Math.round(l.proRataFactor * 100)}%)
                    </>
                  )}
                </TableCell>
                <TableCell className="text-xs text-right font-medium">
                  {l.recoveryType === "owner-only" ? (
                    "—"
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">
                          {formatCurrency(l.proRatedRecoverable, currency, locale)}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="left" className="max-w-sm p-3 text-xs space-y-2">
                        <div className="font-medium text-sm border-b pb-1.5">{l.costLabel}</div>
                        <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                          <span className="text-muted-foreground">{t("reconciliation.col.period")}</span>
                          <span className="text-right tabular-nums">{formatDate(l.costPeriodStart, locale)} → {formatDate(l.costPeriodEnd, locale)}</span>
                          <span className="text-muted-foreground">{t("reconciliation.overview.tip.timeProRata")}</span>
                          <span className="text-right tabular-nums">{l.overlapDays}/{l.totalDays}</span>
                        </div>
                        <div className="grid grid-cols-[1fr_auto] gap-x-3 border-t pt-1.5">
                          <span className="font-medium">{t("reconciliation.overview.tip.timeProRata")}</span>
                          <span className="text-right font-semibold tabular-nums">{(l.proRataFactor * 100).toFixed(1)}%</span>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {overview.lines.length > 0 && (
              <TableRow className="h-8 border-t bg-muted/30">
                <TableCell className="text-xs font-semibold" colSpan={4}>{t("reconciliation.overview.totals")}</TableCell>
                <TableCell className="text-xs text-right font-semibold tabular-nums">{formatCurrency(overview.totals.fullAllocated, currency, locale)}</TableCell>
                <TableCell className="text-xs text-right font-semibold tabular-nums">{formatCurrency(overview.totals.fullRecoverable, currency, locale)}</TableCell>
                <TableCell className="text-xs text-right" />
                <TableCell className="text-xs text-right font-semibold tabular-nums">{formatCurrency(overview.totals.recoverable, currency, locale)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );

  const openDialog = () => {
    if (!canWrite) return;
    setRemoteOverlap(false);
    setStart(defaultStart);
    setEnd(today);
    setChoice(null);
    setNotes("");
    setOpen(true);
  };

  const closeDialog = () => {
    if (saving) return;
    setOpen(false);
    if (remoteOverlap) retryLoad();
  };

  const handleSave = async () => {
    if (!canWrite || !breakdown || breakdown.debtorConflict || saving || loading || remoteOverlap) return;
    setSaving(true);
    try {
      await applyChargesReconciliation({ leaseId: lease.id, window, preview: breakdown, resolution, notes });
      toast({ title: t("reconciliation.toast.created") });
      setOpen(false);
    } catch (error) {
      const failure = saveFailure(error);
      if (failure === "overlap") {
        setRemoteOverlap(true);
        return;
      }
      if (failure === "stale") {
        setChoice(null);
        retryLoad();
      }
      const description = {
        stale: t("reconciliation.changed"),
        busy: t("reconciliation.busy"),
        timeout: t("reconciliation.timeout"),
        forbidden: t("reconciliation.denied"),
        duplicate: t("reconciliation.unconfirmed"),
        unknown: t("reconciliation.unconfirmed"),
      }[failure];
      toast({ title: t("reconciliation.toast.saveFailed"), description, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canWrite || deleting) return;
    setDeleting(true);
    try {
      await deleteChargesReconciliation(id);
      toast({ title: t("reconciliation.toast.deleted") });
      setDeleteId(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : undefined;
      toast({
        title: t("reconciliation.toast.deleteFailed"),
        description: message === "reconciliation.deleteAllocated" ? t("reconciliation.toast.deleteAllocated") : message,
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  if (allInclusive) {
    return (
      <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
        <Card>
          <SectionHeader titleClassName="flex items-center gap-1.5" title={<>{t("reconciliation.title")}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground border border-border rounded px-1.5 py-0.5 cursor-help">
                      {t("leases.allInclusive.badge")}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-xs text-xs">
                    {t("leases.pricingMode.allInclusiveHelp")}
                  </TooltipContent>
                </Tooltip></>}>
              <span className="inline-flex items-center justify-center h-7 w-7">
                <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", sectionOpen && "rotate-180")} />
              </span>
            </SectionHeader>
          <CollapsibleContent>
            <CardContent className="space-y-4">
              {overviewCard}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    );
  }

  if (mode === "flat-rate") {
    return (
      <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
      <Card>
        <SectionHeader titleClassName="flex items-center gap-1.5" title={<>{t("reconciliation.title")}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground border border-border rounded px-1.5 py-0.5 cursor-help">
                      {t("reconciliation.flatBadge")}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-xs text-xs">
                    {t("leases.pricingMode.flatChargesHelp")}
                  </TooltipContent>
                </Tooltip></>}>
            <span className="inline-flex items-center justify-center h-7 w-7">
              <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", sectionOpen && "rotate-180")} />
            </span>
          </SectionHeader>
        <CollapsibleContent>
          <CardContent className="space-y-4">
            {overviewCard}
          </CardContent>
        </CollapsibleContent>
      </Card>
      </Collapsible>
    );
  }

  return (
    <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
    <Card>
      <SectionHeader titleClassName="flex flex-col items-start gap-0.5" title={<><span className="leading-tight">{t("reconciliation.title")}</span>
            <span className="text-[10px] text-muted-foreground font-normal">
              {"\n"}
            </span></>}>
          <div className="flex items-center gap-2">
            {canWrite && <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); openDialog(); }}>
              <Calculator className="h-3.5 w-3.5 mr-1" />{t("reconciliation.runButton")}
            </Button>}
            <span className="inline-flex items-center justify-center h-7 w-7">
              <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", sectionOpen && "rotate-180")} />
            </span>
          </div>
        </SectionHeader>
      <CollapsibleContent>
      <CardContent className="space-y-4">
        {overviewCard}
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("reconciliation.noHistory")}</p>
        ) : (
          <div className="rounded border overflow-hidden">
            <Table className="[&_th]:px-2 [&_td]:px-2">
              <TableHeader>
                <TableRow className="h-8">
                  <TableHead className="h-8 text-xs">{t("reconciliation.periodStart")}</TableHead>
                  <TableHead className="h-8 text-xs">{t("reconciliation.periodEnd")}</TableHead>
                  <TableHead className="h-8 text-xs text-right">{t("prof.recovery.provisionsBilled")}</TableHead>
                  <TableHead className="h-8 text-xs text-right">{t("reconciliation.provisionsCollected")}</TableHead>
                  <TableHead className="h-8 text-xs text-right">{t("reconciliation.actualRecoverable")}</TableHead>
                  <TableHead className="h-8 text-xs text-right">{t("reconciliation.delta")}</TableHead>
                  <TableHead className="h-8 text-xs">{t("reconciliation.resolution")}</TableHead>
                  <TableHead className="h-8 w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map(r => (
                  <TableRow key={r.id} className="h-8">
                    <TableCell className="text-xs">{formatDate(r.periodStart, locale)}</TableCell>
                    <TableCell className="text-xs">{formatDate(r.periodEnd, locale)}</TableCell>
                    <TableCell className="text-xs text-right">{r.provisionsBilled == null ? "-" : formatCurrency(r.provisionsBilled, currency, locale)}</TableCell>
                    <TableCell className="text-xs text-right">{formatCurrency(r.provisionsCollected, currency, locale)}</TableCell>
                    <TableCell className="text-xs text-right">{formatCurrency(r.actualRecoverable, currency, locale)}</TableCell>
                    <TableCell className={`text-xs text-right font-medium ${r.delta > 0 ? "text-success" : r.delta < 0 ? "text-destructive" : ""}`}>
                      {formatCurrency(r.delta, currency, locale)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {t(`reconciliation.resolution.${r.resolution === "carry-forward" ? "carry" : r.resolution}` as never)}
                      {r.resolution === "carry-forward" && remainingCredit.has(r.receivableItemId) && (
                        <div className="text-muted-foreground">
                          {uiLocale === "fr" ? "Crédit restant" : "Credit remaining"}: {remainingCredit.get(r.receivableItemId)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {canWrite && <Button variant="ghost" size="icon" aria-label={t("reconciliation.delete")} onClick={() => setDeleteId(r.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      </CollapsibleContent>
      <AlertDialog open={canWrite && deleteId !== null} onOpenChange={(nextOpen) => { if (!nextOpen && !deleting) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("reconciliation.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("reconciliation.deleteConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("action.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => { event.preventDefault(); if (deleteId) void handleDelete(deleteId); }}
            >{t("reconciliation.delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={canWrite && open} onOpenChange={(nextOpen) => { if (!nextOpen) closeDialog(); }}>
        <DialogContent size="large">
          <DialogHeader>
            <DialogTitle>{t("reconciliation.dialogTitle")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>{t("reconciliation.periodStart")}</Label>
                <DateInput value={start} onChange={setStart} disabled={remoteOverlap || saving} aria-invalid={remoteOverlap || Boolean(periodError)} />
              </div>
              <div>
                <Label>{t("reconciliation.periodEnd")}</Label>
                <DateInput value={end} onChange={setEnd} disabled={remoteOverlap || saving} aria-invalid={remoteOverlap || Boolean(periodError)} />
              </div>
            </div>
            {(periodError || remoteOverlap) && (
              <p role="alert" className="text-sm text-destructive">{remoteOverlap ? t("reconciliation.concurrentOverlap") : periodError}</p>
            )}

            {breakdown && !remoteOverlap && (
              <>
                {breakdown.debtorConflict && (
                  <p role="alert" className="text-xs text-destructive">
                    {uiLocale === "fr"
                      ? "Certaines provisions ne correspondent pas au locataire facturé. Vérifiez la période et le locataire."
                      : "The provisions do not match the billing tenant. Check the period and tenant."}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div className="rounded border p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">{t("prof.recovery.provisionsBilled")}</div>
                    <div className="text-base font-semibold">{formatCurrency(breakdown.provisionsBilled, currency, locale)}</div>
                  </div>
                  <div className="rounded border p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">{t("reconciliation.provisionsCollected")}</div>
                    <div className="text-base font-semibold">{formatCurrency(breakdown.provisionsCollected, currency, locale)}</div>
                  </div>
                  <div className="rounded border p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">{t("reconciliation.actualRecoverable")}</div>
                    <div className="text-base font-semibold">{formatCurrency(breakdown.actualRecoverable, currency, locale)}</div>
                  </div>
                  <div className={`rounded border p-3 ${breakdown.delta > 0 ? "border-success/40 bg-success/5" : breakdown.delta < 0 ? "border-destructive/40 bg-destructive/5" : ""}`}>
                    <div className="text-[10px] uppercase text-muted-foreground">
                      {Math.abs(breakdown.delta) < 0.01 ? t("reconciliation.deltaBalanced") : breakdown.delta > 0
                        ? (uiLocale === "fr" ? "Excédent facturé" : "Excess billed") : t("reconciliation.deltaShortfall")}
                    </div>
                    <div className="text-base font-semibold">{formatCurrency(breakdown.delta, currency, locale)}</div>
                  </div>
                </div>

                <div>
                  <Label className="text-xs">{t("reconciliation.costBreakdown")}</Label>
                  <div className="rounded border overflow-hidden mt-1">
                    <Table className="[&_th]:px-2 [&_td]:px-2">
                      <TableHeader>
                        <TableRow className="h-8">
                          <TableHead className="h-8 text-xs">{t("reconciliation.col.cost")}</TableHead>
                          <TableHead className="h-8 text-xs">{t("reconciliation.overview.col.unit")}</TableHead>
                          <TableHead className="h-8 text-xs">{t("reconciliation.col.period")}</TableHead>
                          <TableHead className="h-8 text-xs text-right">{t("reconciliation.col.full")}</TableHead>
                          <TableHead className="h-8 text-xs text-right">{t("reconciliation.col.overlap")}</TableHead>
                          <TableHead className="h-8 text-xs text-right">{t("reconciliation.col.prorated")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {breakdown.lines.length === 0 ? (
                          <TableRow><TableCell colSpan={6} className="text-xs text-muted-foreground text-center py-3">{t("reconciliation.noCosts")}</TableCell></TableRow>
                        ) : breakdown.lines.map((l, index) => (
                          <TableRow key={`${l.costEntryId}-${l.unitId ?? "legacy"}-${index}`} className="h-8">
                            <TableCell className="text-xs">
                              <Link to={`/costs/entries?edit=${l.costEntryId}`} className={detailLinkClass}>
                                {l.label}
                              </Link>
                            </TableCell>
                            <TableCell className="text-xs">{l.unitLabel ?? units.find(unit => unit.id === lease.unitId)?.unitCode ?? "—"}</TableCell>
                            <TableCell className="text-xs">{formatDate(l.costPeriodStart, locale)} → {formatDate(l.costPeriodEnd, locale)}</TableCell>
                            <TableCell className="text-xs text-right">{formatCurrency(l.fullRecoverable, currency, locale)}</TableCell>
                            <TableCell className="text-xs text-right">{l.overlapDays}/{l.totalDays} ({Math.round(l.proRataFactor * 100)}%)</TableCell>
                            <TableCell className="text-xs text-right font-medium">{formatCurrency(l.proRatedRecoverable, currency, locale)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div>
                  <Label className="text-xs">{t("reconciliation.resolution")}</Label>
                  <RadioGroup value={resolution} onValueChange={v => setChoice(v as ReconciliationResolution)} className="mt-1 space-y-1">
                    {breakdown.delta < -0.005 && (
                      <label className="flex items-start gap-2 text-sm cursor-pointer">
                        <RadioGroupItem value="owe" className="mt-1" />
                        <div><div className="font-medium">{t("reconciliation.resolution.owe")}</div><div className="text-xs text-muted-foreground">{t("reconciliation.resolution.oweHelp")}</div></div>
                      </label>
                    )}
                    {breakdown.delta > 0.005 && (
                      <>
                        <label className="flex items-start gap-2 text-sm cursor-pointer">
                          <RadioGroupItem value="carry-forward" className="mt-1" />
                          <div><div className="font-medium">{t("reconciliation.resolution.carry")}</div><div className="text-xs text-muted-foreground">{t("reconciliation.resolution.carryHelp")}</div></div>
                        </label>
                        <label className="flex items-start gap-2 text-sm cursor-pointer">
                          <RadioGroupItem value="refund" className="mt-1" />
                          <div><div className="font-medium">{t("reconciliation.resolution.refund")}</div><div className="text-xs text-muted-foreground">{t("reconciliation.resolution.refundHelp")}</div></div>
                        </label>
                      </>
                    )}
                    <label className="flex items-start gap-2 text-sm cursor-pointer">
                      <RadioGroupItem value="none" className="mt-1" />
                      <div><div className="font-medium">{t("reconciliation.resolution.none")}</div></div>
                    </label>
                  </RadioGroup>
                </div>

                <div>
                  <Label className="text-xs">{t("reconciliation.notes")}</Label>
                  <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            {remoteOverlap ? (
              <Button onClick={closeDialog}>{t("reconciliation.reload")}</Button>
            ) : (
              <>
                <Button variant="outline" disabled={saving} onClick={closeDialog}>{t("action.cancel")}</Button>
                <Button onClick={handleSave} disabled={!breakdown || breakdown.debtorConflict || saving || loading}>{t("reconciliation.confirm")}</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
    </Collapsible>
  );
}
