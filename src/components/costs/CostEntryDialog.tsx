import { formatCurrency, formatPercent } from "@/lib/formatters";
import { useEffect, useMemo, useState } from "react";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import { DateInput } from "@/components/shared/DateInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogHeader, DialogTitle, } from "@/components/ui/dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import {
  CostEntry, CostEntryStatus, CostFrequency, CostNature, RecoveryType, CostRecognitionMode,
  COST_ENTRY_STATUS_LABELS, COST_FREQUENCY_LABELS, RECOVERY_TYPE_LABELS, COST_RECOGNITION_MODE_LABELS,
} from "@/types/costs";
import type { TranslationKey } from "@/i18n/translations";
import { validateDateOrder } from "@/lib/dateValidation";
import { positiveNumber } from "@/lib/validation";
import { costOwnershipKey, getEffectivePropertyCostAmount, getManagedOwnershipShare, savedCostBasis } from "@/lib/propertyOwnership";
import { computeAllocations } from "@/lib/costAllocation";
import { recurringMonths } from "@/lib/costRecognition";
import { validRecoverablePercentage } from "@/lib/costRecovery";

type FormData = Omit<CostEntry, "id" | "createdAt" | "updatedAt">;
type CostEntryErrorKey = "categoryId" | "propertyId" | "label" | "amount" | "startDate" | "amortizationStartDate" | "amortizationEndDate" | "recoverablePercentage";

const buildEmpty = (prefillPropertyId?: string, prefillUnitId?: string | null): FormData => ({
  categoryId: "",
  propertyId: prefillPropertyId ?? "",
  unitId: prefillUnitId ?? null,
  label: "",
  description: "",
  frequency: "monthly",
  startDate: "",
  endDate: null,
  amount: 0,
  currencyCode: "EUR",
  recognitionMode: "immediate",
  amortizationStartDate: null,
  amortizationEndDate: null,
  isTax: false,
  recoveryType: "owner-only",
  recoverablePercentage: null,
  allocationRuleId: null,
  vendorName: "",
  invoiceReference: "",
  status: "draft",
  notes: "",
});

interface CostEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: CostEntry | null;
  prefillPropertyId?: string;
  prefillUnitId?: string | null;
  lockPropertyAndUnit?: boolean;
}

export function CostEntryDialog({
  open, onOpenChange, editing = null,
  prefillPropertyId, prefillUnitId, lockPropertyAndUnit = false,
}: CostEntryDialogProps) {
  const {
    costCategories, properties, units, allocationRules, allocationRuleUnitShares, costAllocationResults,
    leases, leaseUnitAssignments,
    addCostEntryPersisted, updateCostEntry, getCostCategoryById,
  } = useAppData();
  const { t,locale } = useSettings();
  const { toast } = useToast();

  const natureLabel = (n: CostNature) => t(`costs.nature.${n}` as TranslationKey);
  const recoveryLabel = (r: RecoveryType) => t(`costs.recovery.${r}` as TranslationKey);
  const frequencyLabel = (f: CostFrequency) => t(`costs.frequency.${f}` as TranslationKey);
  const statusLabel = (s: CostEntryStatus) => t(`costs.entryStatus.${s}` as TranslationKey);
  const recognitionLabel = (m: CostRecognitionMode) => t(`costRecognition.${m}` as TranslationKey);

  const [form, setForm] = useState<FormData>(() => buildEmpty(prefillPropertyId, prefillUnitId));
  const [errors, setErrors] = useState<Partial<Record<CostEntryErrorKey, string>>>({});
  const [confirmed, setConfirmed] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmed(null);
    if (editing) {
      const { id, createdAt, updatedAt, ...rest } = editing;
      setForm({
        ...rest,
        recoverablePercentage: editing.recoveryType === "partially-recoverable"
          ? editing.recoverablePercentage ?? 50
          : null,
      });
    } else {
      const initial = buildEmpty(prefillPropertyId, prefillUnitId);
      const prop = prefillPropertyId ? properties.find(p => p.id === prefillPropertyId) : undefined;
      if (prop) initial.currencyCode = prop.currencyCode;
      setForm(initial);
    }
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, prefillPropertyId, prefillUnitId]);

  const propertyUnits = useMemo(() => {
    if (!form.propertyId) return [];
    return units.filter(u => u.propertyId === form.propertyId);
  }, [form.propertyId, units]);

  const propertyRules = useMemo(() => {
    if (!form.propertyId) return [];
    return allocationRules.filter(r => r.propertyId === form.propertyId);
  }, [form.propertyId, allocationRules]);
  const selectedProperty = useMemo(
    () => properties.find(p => p.id === form.propertyId),
    [form.propertyId, properties],
  );
  const ownershipPreview = useMemo(() => {
    if (!selectedProperty) return null;
    const basis = savedCostBasis(form);
    if (basis) return basis.partial && basis.base && basis.ownedShares != null
      ? { ...basis, ratio: basis.ownedShares / basis.base } : null;
    if (!selectedProperty.isPartiallyOwned) return null;
    const rule = propertyRules.find(r => r.id === form.allocationRuleId);
    return getManagedOwnershipShare(selectedProperty, units, selectedProperty.id, costOwnershipKey(rule));
  }, [selectedProperty, units, propertyRules, form]);
  const amountValid = positiveNumber(form.amount);
  const review = useMemo(() => {
    if (!editing || editing.unitId || editing.ownerBasis !== null || editing.status === "draft"
      || editing.recoveryType === "informational" || !selectedProperty || !amountValid) return null;
    const next = { ...editing, ...form };
    const rule = propertyRules.find(r => r.id === next.allocationRuleId);
    const old = costAllocationResults.filter(row => row.costEntryId === editing.id);
    const proposed = rule ? computeAllocations(next, rule, units, allocationRuleUnitShares, selectedProperty,
      { leases, assignments: leaseUnitAssignments }) : [];
    const owner = getEffectivePropertyCostAmount(next, selectedProperty, units, rule);
    const lines = [...new Set([...old, ...proposed].map(row => row.unitId))].map(id => ({
      id, label: units.find(u => u.id === id)?.unitCode ?? id,
      before: old.find(row => row.unitId === id)?.allocatedAmount ?? 0,
      after: proposed.find(row => row.unitId === id)?.allocatedAmount ?? 0,
    }));
    return { owner, lines, key: JSON.stringify([editing.id, editing.updatedAt, form, owner, lines]) };
  }, [editing, form, selectedProperty, amountValid, propertyRules, costAllocationResults, units,
    allocationRuleUnitShares, leases, leaseUnitAssignments]);
  const handleSave = async () => {
    if (review && review.key !== confirmed) return;
    const nextErrors: Partial<Record<CostEntryErrorKey, string>> = {};
    if (!form.categoryId) nextErrors.categoryId = t("common.mandatoryField");
    if (!form.propertyId) nextErrors.propertyId = t("common.mandatoryField");
    if (!form.label.trim()) nextErrors.label = t("common.mandatoryField");
    if (!amountValid) nextErrors.amount = t("common.positiveAmount");
    if (!form.startDate) nextErrors.startDate = t("common.mandatoryField");
    if (form.recoveryType === "partially-recoverable" && form.recoverablePercentage == null) {
      nextErrors.recoverablePercentage = t("common.mandatoryField");
    } else if (!validRecoverablePercentage(form.recoveryType, form.recoverablePercentage)) {
      nextErrors.recoverablePercentage = t("costs.recoverablePercentageInvalid");
    }
    if (form.recognitionMode === "amortized") {
      if (!form.amortizationStartDate) nextErrors.amortizationStartDate = t("common.mandatoryField");
      if (!form.amortizationEndDate) nextErrors.amortizationEndDate = t("common.mandatoryField");
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast({ title: t("common.validationError"), description: t("common.fixHighlightedFields"), variant: "destructive" });
      return;
    }
    const dateErrors = validateDateOrder([
      { earlier: form.startDate, later: form.endDate, message: t("validation.dates.endBeforeStart") },
      { earlier: form.amortizationStartDate, later: form.amortizationEndDate, message: t("costRecognition.invalidDates") },
    ]);
    if (dateErrors.length > 0) {
      toast({ title: t("validation.dates.title"), description: dateErrors.join(" "), variant: "destructive" });
      return;
    }
    const category = getCostCategoryById(form.categoryId);
    const entry = {
      ...form,
      ...(review ? { confirmReallocation: true } : {}),
      isTax: category?.nature === "tax",
      recoverablePercentage: form.recoveryType === "partially-recoverable"
        ? form.recoverablePercentage
        : editing?.recoveryType === "partially-recoverable" ? null : undefined,
      amortizationStartDate: form.recognitionMode === "amortized" ? form.amortizationStartDate : null,
      amortizationEndDate: form.recognitionMode === "amortized" ? form.amortizationEndDate : null,
    };
    try {
      if (editing) {
        await updateCostEntry({ ...editing, ...entry });
        toast({ title: t("common.updated"), description: form.label });
      } else {
        await addCostEntryPersisted(entry);
        toast({ title: t("common.added"), description: form.label });
      }
    } catch (err) {
      const message = err && typeof err === "object" && "message" in err ? String(err.message) : "";
      const description = message === "unverifiedCostSplit" ? t("costs.unverifiedSplit")
        : message.startsWith("Reverse the cost payment") ? t("costs.paidInvoiceLocked")
        : err instanceof Error ? err.message : "Cost entry could not be saved.";
      toast({ title: t("common.validationError"), description, variant: "destructive" });
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? t("costs.editEntry") : t("costs.addEntry")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <FormField label={t("table.category")} required error={errors.categoryId}>
            <Select value={form.categoryId} onValueChange={v => {
              const cat = costCategories.find(c => c.id === v);
              const recoveryType = cat?.recoveryTypeDefault ?? form.recoveryType;
              setForm({
                ...form,
                categoryId: v,
                isTax: cat?.nature === "tax",
                recoveryType,
                recoverablePercentage: recoveryType === "partially-recoverable" && form.recoveryType === "partially-recoverable"
                  ? form.recoverablePercentage : null,
                recognitionMode: cat?.recognitionModeDefault ?? form.recognitionMode ?? "immediate",
              });
            }}>
              <SelectTrigger aria-invalid={!!errors.categoryId}><SelectValue placeholder={t("costs.selectCategory")} /></SelectTrigger>
              <SelectContent>
                {costCategories.filter(c => c.isActive).map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name} ({natureLabel(c.nature)})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={t("table.property")} required error={errors.propertyId}>
            <Select
              value={form.propertyId}
              onValueChange={v => {
                const prop = properties.find(p => p.id === v);
                setForm({ ...form, propertyId: v, unitId: null, allocationRuleId: null, currencyCode: prop?.currencyCode ?? "EUR" });
              }}
              disabled={lockPropertyAndUnit}
            >
              <SelectTrigger aria-invalid={!!errors.propertyId}><SelectValue placeholder={t("costs.selectProperty")} /></SelectTrigger>
              <SelectContent>
                {properties.filter(p => p.status === "active").map(p => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={<>{t("table.unit")} ({t("common.optional")})</>}>
            <Select
              value={form.unitId ?? "__none__"}
              onValueChange={v => setForm({ ...form, unitId: v === "__none__" ? null : v, allocationRuleId: v === "__none__" ? form.allocationRuleId : null })}
              disabled={lockPropertyAndUnit}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{t("costs.propertyLevel")}</SelectItem>
                {propertyUnits.map(u => (
                  <SelectItem key={u.id} value={u.id}>{u.unitLabel} ({u.unitCode})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={t("costs.label")} required error={errors.label}>
            <Input value={form.label} aria-invalid={!!errors.label} onChange={e => setForm({ ...form, label: e.target.value })} />
            {/(emprunt|crédit|hypoth[eè]que|prêt|intérêts|mortgage|\bloan\b|\binterest\b|remboursement bancaire)/i.test([form.label, getCostCategoryById(form.categoryId)?.name].join(" ")) && <p role="status" className="text-sm text-warning">{locale==="fr"?"Si cet emprunt est déjà suivi dans Emprunts, ne comptabilisez pas ses échéances une seconde fois ici.":"If this loan is already tracked in Loans, do not count its payments again here."}</p>}
          </FormField>
          <FormField label={t("common.description")}>
            <Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label={t("costs.frequency")}>
              <Select value={form.frequency} onValueChange={v => setForm({ ...form, frequency: v as CostFrequency })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(COST_FREQUENCY_LABELS) as CostFrequency[]).map(f => (
                    <SelectItem key={f} value={f}>{frequencyLabel(f)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label={recurringMonths(form) ? (locale === "fr" ? "Montant par échéance" : "Amount per occurrence") : t("costs.amount")} required error={errors.amount}>
              <Input type="number" min={0} step={0.01} value={form.amount || ""} onChange={e => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} aria-invalid={!!errors.amount} />
            </FormField>
          </div>
          <div className="space-y-2">
            <Label>{t("costRecognition.label")}</Label>
            <Select value={form.recognitionMode ?? "immediate"} onValueChange={v => setForm({ ...form, recognitionMode: v as CostRecognitionMode })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(COST_RECOGNITION_MODE_LABELS) as CostRecognitionMode[]).map(mode => (
                  <SelectItem key={mode} value={mode}>{recognitionLabel(mode)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.recognitionMode === "amortized" && (
              <p className="text-xs text-muted-foreground">{t("costRecognition.description")}</p>
            )}
          </div>
          {(form.recognitionMode ?? "immediate") === "amortized" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t("costRecognition.start")} required error={errors.amortizationStartDate}>
                <DateInput value={form.amortizationStartDate ?? ""} aria-invalid={!!errors.amortizationStartDate} onChange={value => setForm({ ...form, amortizationStartDate: value || null })} />
              </FormField>
              <FormField label={t("costRecognition.end")} required error={errors.amortizationEndDate}>
                <DateInput value={form.amortizationEndDate ?? ""} aria-invalid={!!errors.amortizationEndDate} onChange={value => setForm({ ...form, amortizationEndDate: value || null })} />
              </FormField>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label={t("costs.startDate")} required error={errors.startDate}>
              <DateInput value={form.startDate} aria-invalid={!!errors.startDate} onChange={value => setForm({ ...form, startDate: value })} />
            </FormField>
            <FormField label={t("costs.endDate")}>
              <DateInput value={form.endDate ?? ""} onChange={value => setForm({ ...form, endDate: value || null })} />
            </FormField>
          </div>
          <FormField label={t("costs.recoveryType")}>
            <Select value={form.recoveryType} onValueChange={v => setForm({ ...form, recoveryType: v as RecoveryType, recoverablePercentage: v === "partially-recoverable" ? form.recoverablePercentage : null })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(RECOVERY_TYPE_LABELS) as RecoveryType[]).map(r => (
                  <SelectItem key={r} value={r}>{recoveryLabel(r)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {form.recoveryType === "partially-recoverable" && (
            <FormField label={t("costs.recoverablePercentage")} required error={errors.recoverablePercentage}>
              <Input
                type="number"
                min="0.01"
                max="99.99"
                step="0.01"
                value={form.recoverablePercentage ?? ""}
                onChange={event => setForm({ ...form, recoverablePercentage: event.target.value === "" ? null : Number(event.target.value) })}
                aria-invalid={!!errors.recoverablePercentage}
              />
            </FormField>
          )}
          {!form.unitId && form.propertyId && (
            <FormField label={t("costs.allocationRule")}>
              <Select value={form.allocationRuleId ?? "__none__"} onValueChange={v => setForm({ ...form, allocationRuleId: v === "__none__" ? null : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("common.none")}</SelectItem>
                  {propertyRules.map(r => (
                    <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}
          {!form.unitId && ownershipPreview && (
            <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              {t("costs.partialOwnershipInvoiceNote")
                .replace("{shares}", String(ownershipPreview.ownedShares))
                .replace("{base}", String(ownershipPreview.base))
                .replace("{percent}", formatPercent(ownershipPreview.ratio, locale, 2))}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label={t("costs.vendorName")}>
              <Input value={form.vendorName} onChange={e => setForm({ ...form, vendorName: e.target.value })} />
            </FormField>
            <FormField label={t("costs.invoiceReference")}>
              <Input value={form.invoiceReference} onChange={e => setForm({ ...form, invoiceReference: e.target.value })} />
            </FormField>
          </div>
          <FormField label={t("filter.status")}>
            <Select value={form.status} onValueChange={v => setForm({ ...form, status: v as CostEntryStatus })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(COST_ENTRY_STATUS_LABELS) as CostEntryStatus[]).map(s => (
                  <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={t("common.notes")}>
            <Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} />
          </FormField>
          {review && <section className="space-y-2 border-t pt-3 text-sm">
            <p>{t("properties.ownedShare")}: {formatCurrency(review.owner, form.currencyCode, selectedProperty?.locale)}</p>
            {review.lines.map(line => <div key={line.id} className="flex flex-wrap justify-between gap-x-2 tabular-nums">
              <span>{line.label}</span>
              <span>{formatCurrency(line.before, editing!.currencyCode, selectedProperty?.locale)}{" → "}
                {formatCurrency(line.after, form.currencyCode, selectedProperty?.locale)}</span>
            </div>)}
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={confirmed === review.key}
                onChange={e => setConfirmed(e.target.checked ? review.key : null)} />
              {t("costs.confirmReallocation")}
            </label>
          </section>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t("action.cancel")}</Button>
          <Button disabled={!!review && review.key !== confirmed} onClick={handleSave}>{editing ? t("action.saveChanges") : t("action.create")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
