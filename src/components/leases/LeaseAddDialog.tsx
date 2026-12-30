import { LeaseUnitFields, type UnitRow } from "./LeaseUnitFields";
import { useEffect, useMemo, useRef, useState } from "react";
import { localTodayISO } from "@/lib/calendarToday";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/hooks/use-toast";
import { useIntegrityState } from "@/hooks/use-integrity-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogHeader, DialogTitle, } from "@/components/ui/dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/shared/EmptyState";
import { FormField } from "@/components/shared/FormField";
import { DateInput } from "@/components/shared/DateInput";
import { AlertTriangle, Info, Plus, X as XIcon, Search, Users, ChevronDown } from "lucide-react";
import { Lease, LifecycleStage, RentFormula, Tenant, TenantStatus, getTenantFullName, isAncillaryUnitType } from "@/types";
import { validateLeaseUnits, type DraftAssignment } from "@/lib/integrity/leaseUnitAssignmentIntegrity";
import { getAllRentTiers, getMonthlyRentForMonths } from "@/lib/rentTiers";
import { generateHistoricalPaidLeaseReceivables } from "@/lib/leaseReceivables";
import { formatCurrency as fmtCurrency, getCurrencySymbol } from "@/lib/formatters";
import { StatusTransitionAlert } from "@/components/shared/StatusTransitionAlert";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { parseNoticeText, serializeNotice, type NoticeUnit } from "@/lib/noticePeriod";
import { validateDateOrder } from "@/lib/dateValidation";
import { isValidEmail } from "@/lib/validation";
import { leaseDepositInput, leaseTenantFields } from "@/lib/leaseInputs";
import { errorMessage } from "@/lib/errorMessage";

type LeaseFormData = Omit<Lease, "id" | "createdAt" | "updatedAt">;
type TenantFormData = Omit<Tenant, "id" | "createdAt" | "updatedAt">;
type LeaseErrorKey = "leaseReference" | "propertyId" | "units" | "primaryTenantId" | "dueDayOfMonth";
type InlineTenantErrorKey = "firstName" | "lastName" | "email";


const LEASE_STAGES: { value: LifecycleStage; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "pending-signature", label: "Pending Signature" },
  { value: "signed", label: "Signed" },
  { value: "active", label: "Active" },
  { value: "ended", label: "Ended" },
  { value: "terminated", label: "Terminated" },
];

const TENANT_STATUSES: { value: TenantStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "applicant", label: "Applicant" },
  { value: "former", label: "Former" },
];

const HISTORICAL_BACKFILL_STAGES = new Set<LifecycleStage>(["active", "ended", "terminated"]);

interface LeaseAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (lease: Lease) => void;
  /** When set, locks the property to this id and pre-adds a primary unit row. */
  prefillPropertyId?: string;
  prefillUnitId?: string;
}

export function LeaseAddDialog({ open, onOpenChange, onCreated, prefillPropertyId, prefillUnitId }: LeaseAddDialogProps) {
  const {
    tenants, units, properties, addLease, addTenantPersisted, updateUnitPersisted,
  } = useAppData();
  const { toast } = useToast();
  const { t } = useSettings();
  const integrityState = useIntegrityState();
  const [savingLease, setSavingLease] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const isMainRow = (row: Pick<UnitRow, "unitId">) => {
    const unit = units.find(u => u.id === row.unitId);
    return !!unit && !isAncillaryUnitType(unit.unitType);
  };

  const buildEmptyForm = (): LeaseFormData => ({
    leaseReference: "",
    propertyId: prefillPropertyId ?? properties[0]?.id ?? "",
    unitId: prefillUnitId ?? "",
    primaryTenantId: "",
    coTenantIds: [], lifecycleStage: "draft", startDate: "", endDate: "",
    // dueDayOfMonth: 0 = unset. User must enter a value (1–28) before saving.
    monthlyRent: 0, monthlyCharges: 0, dueDayOfMonth: 0,
    depositOrGuaranteeAmount: null, noticePeriodText: "3 months",
    signedDate: null, notes: "", rentFormula: 1,
    noticeGiven: false, noticeDate: null, intendedMoveOutDate: null, terminationReason: null,
    moveInScheduledDate: null, moveInActualDate: null, moveInMeterReading: null, moveInWaterMeterReading: null,
    moveInChecklist: { leaseSigned: false, firstPaymentReceived: false, guaranteeConfirmed: false, keysHandedOver: false, meterReadingCaptured: false, tenantDocumentsComplete: false },
    moveOutScheduledDate: null, moveOutActualDate: null, moveOutMeterReading: null, moveOutWaterMeterReading: null,
    moveOutChecklist: { noticeConfirmed: false, moveOutDateConfirmed: false, keysReturned: false, moveOutMeterReadingCaptured: false, balanceReviewed: false, guaranteeReviewCompleted: false },
    moveOutNotes: "", keyHandoverCount: 0, keyReturnCount: 0, keys: [], returnStatus: null, returnNotes: "",
    hasAdvancePayment: false, advancePaymentAmount: null, advancePaymentDate: null,
    advanceAllocationMethod: null, advanceAppliedTo: null, advanceAllocationStartDate: null,
    advanceAllocationDurationMonths: null, fixedMonthlyReductionAmount: null,
    advanceCycleLeadDays: 15,
    chargesBillingMode: "provision-reconciled",
    pricingMode: "separated",
    indexationEnabled: false,
    indexationFrequency: "yearly",
    indexationBaseDate: null,
    indexationBaseIndex: null,
    indexationCurrentIndex: null,
    indexationCapPercent: null,
    indexationRoundingMode: "nearest-cent",
    indexationNotes: "",
  });

  const emptyTenantForm: TenantFormData = {
    kind: "individual",
    firstName: "", lastName: "", email: "", phone: "",
    dateOfBirth: null, identificationNumber: null, currentAddress: null,
    status: "active", notes: "",
    companyName: null, legalForm: null, registrationNumber: null, vatNumber: null,
    contactFirstName: null, contactLastName: null, contactRole: null,
  };

  const [form, setForm] = useState<LeaseFormData>(buildEmptyForm);
  const [depositText, setDepositText] = useState("");
  const deposit = leaseDepositInput(depositText);
  const [unitRows, setUnitRows] = useState<UnitRow[]>([]);
  const [tenantForm, setTenantForm] = useState<TenantFormData>({ ...emptyTenantForm });
  const [step, setStep] = useState(1);
  const stepsRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const body = stepsRef.current?.closest("[data-form-body]");
    if (body) body.scrollTop = 0;
  }, [step]);
  const [tenantSubView, setTenantSubView] = useState<"workspace" | "search" | "create">("workspace");
  const [pendingExistingTenantId, setPendingExistingTenantId] = useState<string>("");
  const [formulaDraftOpen, setFormulaDraftOpen] = useState(false);
  const [formulaDraft, setFormulaDraft] = useState({ durationMonths: "", monthlyRent: "" });
  const [errors, setErrors] = useState<Partial<Record<LeaseErrorKey, string>>>({});
  const [tenantErrors, setTenantErrors] = useState<Partial<Record<InlineTenantErrorKey, string>>>({});

  const buildEmptyUnitRow = (seed?: Partial<Pick<UnitRow, "startDate" | "endDate">>): UnitRow => ({
    unitId: "",
    rentShare: 0,
    chargesShare: 0,
    startDate: seed?.startDate ?? "",
    endDate: seed?.endDate ?? null,
  });

  const buildDefaultUnitRowForProperty = (
    propertyId: string,
    seed?: Partial<Pick<UnitRow, "startDate" | "endDate">>,
  ): UnitRow => {
    const [firstUnit] = units
      .filter(unit => unit.propertyId === propertyId)
      .sort((a, b) => a.unitCode.localeCompare(b.unitCode, undefined, { numeric: true, sensitivity: "base" }));
    if (!firstUnit) return buildEmptyUnitRow(seed);
    return {
      unitId: firstUnit.id,
      rentShare: getMonthlyRentForMonths(firstUnit, 1) ?? firstUnit.baseRent ?? 0,
      chargesShare: form.pricingMode === "all-inclusive" ? 0 : (firstUnit.baseCharges ?? 0),
      startDate: seed?.startDate ?? "",
      endDate: seed?.endDate ?? null,
    };
  };

  // Reset internal state every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setSaveError(null);
    const initialForm = buildEmptyForm();
    setForm(initialForm);
    setDepositText("");
    setTenantForm({ ...emptyTenantForm });
    setStep(1);
    setTenantSubView("workspace");
    setPendingExistingTenantId("");
    setFormulaDraftOpen(false);
    setFormulaDraft({ durationMonths: "", monthlyRent: "" });
    setErrors({});
    setTenantErrors({});

    // Pre-add a unit row when a unit is prefilled. The assignment type is
    // derived from the unit type, not selected manually.
    if (prefillUnitId) {
      const u = units.find(uu => uu.id === prefillUnitId);
      setUnitRows([{
        unitId: prefillUnitId,
        rentShare: u?.baseRent ?? 0,
        chargesShare: u?.baseCharges ?? 0,
        startDate: "",
        endDate: null,
      }]);
    } else {
      setUnitRows([buildEmptyUnitRow()]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const formUnits = units.filter(u => u.propertyId === form.propertyId);
  const allInclusive = form.pricingMode === "all-inclusive";

  const commonTiers = useMemo(() => {
    const rowsWithUnits = unitRows
      .map(r => units.find(u => u.id === r.unitId))
      .filter((u): u is NonNullable<typeof u> => !!u);
    if (rowsWithUnits.length === 0) return [];
    const perUnit = rowsWithUnits.map(u =>
      new Map(getAllRentTiers(u).map(tier => [tier.durationMonths, tier.monthlyRent])),
    );
    const [first, ...rest] = perUnit;
    return [...first.entries()]
      .filter(([months]) => rest.every(m => m.has(months)))
      .map(([durationMonths]) => ({ durationMonths }))
      .sort((a, b) => a.durationMonths - b.durationMonths);
  }, [unitRows, units]);

  const selectedProperty = useMemo(
    () => properties.find(p => p.id === form.propertyId),
    [properties, form.propertyId],
  );
  const todayISO = propertyBusinessDateISO(selectedProperty);

  const formulaUnits = useMemo(() => (
    unitRows
      .map(row => units.find(unit => unit.id === row.unitId))
      .filter((unit): unit is NonNullable<typeof unit> => !!unit)
  ), [unitRows, units]);
  const formulaCreationUnit = formulaUnits.length === 1 ? formulaUnits[0] : null;
  const formulaDraftMonths = Number(formulaDraft.durationMonths);
  const formulaDraftRent = Number(formulaDraft.monthlyRent);
  const formulaDraftTotal =
    Number.isFinite(formulaDraftMonths) && Number.isFinite(formulaDraftRent) && formulaDraftMonths > 0 && formulaDraftRent >= 0
      ? formulaDraftMonths * formulaDraftRent
      : null;

  useEffect(() => {
    if (form.rentFormula !== 1 && unitRows.length > 0 && !commonTiers.some(c => c.durationMonths === form.rentFormula)) {
      setForm(f => ({
        ...f, rentFormula: 1,
        hasAdvancePayment: false, advancePaymentAmount: null, advancePaymentDate: null,
        advanceAllocationMethod: null, advanceAppliedTo: null,
        advanceAllocationStartDate: null, advanceAllocationDurationMonths: null,
        fixedMonthlyReductionAmount: null,
      }));
    }
  }, [commonTiers, form.rentFormula, unitRows.length]);

  const totalRent = unitRows.reduce((s, r) => s + (r.rentShare ?? 0), 0);
  const totalCharges = unitRows.reduce((s, r) => s + (r.chargesShare ?? 0), 0);
  const unitDateConflictMessages = useMemo(() => {
    if (!form.propertyId || unitRows.length === 0) return [];
    const draft: DraftAssignment[] = unitRows.map(r => ({
      unitId: r.unitId,
      startDate: r.startDate,
      endDate: r.endDate,
      rentShare: r.rentShare,
      chargesShare: r.chargesShare,
    }));
    return validateLeaseUnits(
      null,
      form.propertyId,
      draft,
      { monthlyRent: totalRent, monthlyCharges: totalCharges },
      integrityState,
    ).blockers
      .filter(b => b.code === "LUA_UNIT_OVERLAP" || b.code === "LUA_BILLING_WINDOW_MISMATCH")
      .map(b => b.message);
  }, [form.propertyId, unitRows, totalRent, totalCharges, integrityState]);
  const historicalBackfillPreview = useMemo(() => {
    if (!HISTORICAL_BACKFILL_STAGES.has(form.lifecycleStage)) return { count: 0 };
    if (!form.propertyId || !form.primaryTenantId) return { count: 0 };
    if (!Number.isInteger(form.dueDayOfMonth) || form.dueDayOfMonth < 1) return { count: 0 };
    if (unitRows.length === 0 || unitRows.some(row => !row.unitId || !row.startDate)) return { count: 0 };
    if (!unitRows.some(row => row.startDate < todayISO)) return { count: 0 };

    const primaryRow = unitRows.find(row => {
      const unit = units.find(u => u.id === row.unitId);
      return !!unit && !isAncillaryUnitType(unit.unitType);
    });
    if (!primaryRow) return { count: 0 };

    const derivedStart = unitRows.map(row => row.startDate).sort()[0];
    const anyOpen = unitRows.some(row => !row.endDate);
    const derivedEnd = anyOpen
      ? ""
      : unitRows.map(row => row.endDate as string).sort().slice(-1)[0];
    const previewLease: Lease = {
      ...form,
      id: "preview",
      startDate: derivedStart,
      endDate: derivedEnd,
      unitId: primaryRow.unitId,
      monthlyRent: totalRent,
      monthlyCharges: allInclusive ? 0 : totalCharges,
      createdAt: todayISO,
      updatedAt: todayISO,
    };
    const assignments = unitRows.map((row, index) => ({
      id: `preview-${index}`,
      leaseId: "preview",
      unitId: row.unitId,
      startDate: row.startDate,
      endDate: row.endDate,
      rentShare: row.rentShare,
      chargesShare: allInclusive ? 0 : row.chargesShare,
      notes: "",
      createdAt: todayISO,
      updatedAt: todayISO,
    }));
    const result = generateHistoricalPaidLeaseReceivables(previewLease, {
      currencyCode: selectedProperty?.currencyCode ?? "EUR",
      genId: prefix => `preview-${prefix}`,
      today: todayISO,
      assignments,
      units,
    });
    return { count: result.receivables.length };
  }, [
    allInclusive,
    form,
    selectedProperty?.currencyCode,
    todayISO,
    totalCharges,
    totalRent,
    unitRows,
    units,
  ]);

  const addUnitRow = () => {
    setUnitRows(prev => {
      const seed = prev[0];
      return [...prev, {
        unitId: "",
        rentShare: 0,
        chargesShare: 0,
        startDate: seed?.startDate ?? "",
        endDate: seed?.endDate ?? null,
      }];
    });
  };
  const removeUnitRow = (idx: number) => {
    setUnitRows(prev => prev.filter((_, i) => i !== idx));
  };
  const updateUnitRow = (idx: number, patch: Partial<UnitRow>) => {
    setUnitRows(prev => prev.map((r, i) => {
      if (i !== idx) return r;
      const next = { ...r, ...patch };
      if (patch.unitId !== undefined) {
        const u = units.find(uu => uu.id === patch.unitId);
        if (u) {
          const tierRent = getMonthlyRentForMonths(u, form.rentFormula);
          next.rentShare = tierRent ?? u.baseRent ?? 0;
          next.chargesShare = allInclusive ? 0 : (u.baseCharges ?? 0);
        }
      }
      if (allInclusive) next.chargesShare = 0;
      return next;
    }));
  };

  const missingUnit = unitRows.length === 0 || unitRows.some(row => !row.unitId);
  const missingMain = !missingUnit && !unitRows.some(isMainRow);
  const validateStepOne = () => {
    const invalidRow = unitRows.some(row => !row.startDate || (row.endDate && row.endDate < row.startDate)
      || row.rentShare < 0 || row.chargesShare < 0);
    const next = {
      leaseReference: !form.leaseReference.trim() ? t("common.mandatoryField") : undefined,
      propertyId: !form.propertyId ? t("common.mandatoryField") : undefined,
      units: missingMain ? t("leases.mainRequired") : missingUnit || invalidRow ? t("common.mandatoryField") : undefined,
    };
    setErrors(prev => ({ ...prev, ...next }));
    return !Object.values(next).some(Boolean);
  };

  const validateStepTwo = () => {
    setErrors(prev => ({ ...prev, primaryTenantId: form.primaryTenantId ? undefined : t("common.mandatoryField") }));
    return !!form.primaryTenantId;
  };

  const validateInlineTenant = () => {
    const nextErrors: Partial<Record<InlineTenantErrorKey, string>> = {};
    if (!tenantForm.firstName.trim()) nextErrors.firstName = t("common.mandatoryField");
    if (!tenantForm.lastName.trim()) nextErrors.lastName = t("common.mandatoryField");
    if (!tenantForm.email.trim()) nextErrors.email = t("common.mandatoryField");
    else if (!isValidEmail(tenantForm.email)) nextErrors.email = t("common.invalidEmail");
    setTenantErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const applyRentFormula = (months: RentFormula) => {
    setUnitRows(prev => prev.map(r => {
      const u = units.find(uu => uu.id === r.unitId);
      if (!u) return r;
      const tier = getMonthlyRentForMonths(u, months);
      if (tier == null) return r;
      return {
        ...r,
        rentShare: tier,
        chargesShare: allInclusive ? 0 : (u.baseCharges ?? 0),
      };
    }));
    setForm(f => ({
      ...f,
      rentFormula: months,
      hasAdvancePayment: false, advancePaymentAmount: null, advancePaymentDate: null,
      advanceAllocationMethod: null, advanceAppliedTo: null,
      advanceAllocationStartDate: null, advanceAllocationDurationMonths: null,
      fixedMonthlyReductionAmount: null,
    }));
  };

  const openFormulaDraft = () => {
    if (!formulaCreationUnit) return;
    const currentRent = getMonthlyRentForMonths(formulaCreationUnit, form.rentFormula) ?? formulaCreationUnit.baseRent ?? 0;
    setFormulaDraft({
      durationMonths: "",
      monthlyRent: currentRent ? String(currentRent) : "",
    });
    setFormulaDraftOpen(true);
  };

  const saveFormulaDraft = async () => {
    if (!formulaCreationUnit) {
      toast({ title: "Validation Error", description: "Select one unit before creating a rent formula.", variant: "destructive" });
      return;
    }
    const durationMonths = Math.floor(Number(formulaDraft.durationMonths));
    const monthlyRent = Number(formulaDraft.monthlyRent);
    if (!Number.isInteger(durationMonths) || durationMonths < 1) {
      toast({ title: "Validation Error", description: "Enter a period of at least 1 month.", variant: "destructive" });
      return;
    }
    if (!Number.isFinite(monthlyRent) || monthlyRent < 0) {
      toast({ title: "Validation Error", description: "Enter a valid monthly rent.", variant: "destructive" });
      return;
    }

    const nextUnit = durationMonths === 1
      ? { ...formulaCreationUnit, baseRent: monthlyRent }
      : {
          ...formulaCreationUnit,
          rentTiers: [
            ...(formulaCreationUnit.rentTiers ?? []).filter(tier => tier.durationMonths !== durationMonths),
            { durationMonths, monthlyRent },
          ].sort((a, b) => a.durationMonths - b.durationMonths),
        };
    try {
      await updateUnitPersisted(nextUnit);
    } catch (error) {
      toast({ title: t("settings.saveFailed"), description: error instanceof Error ? error.message : String(error), variant: "destructive" });
      return;
    }
    setUnitRows(prev => prev.map(row => (
      row.unitId === formulaCreationUnit.id
        ? {
            ...row,
            rentShare: monthlyRent,
            chargesShare: allInclusive ? 0 : (formulaCreationUnit.baseCharges ?? 0),
          }
        : row
    )));
    setForm(f => ({
      ...f,
      rentFormula: durationMonths,
      hasAdvancePayment: false, advancePaymentAmount: null, advancePaymentDate: null,
      advanceAllocationMethod: null, advanceAppliedTo: null,
      advanceAllocationStartDate: null, advanceAllocationDurationMonths: null,
      fixedMonthlyReductionAmount: null,
    }));
    setFormulaDraftOpen(false);
    setFormulaDraft({ durationMonths: "", monthlyRent: "" });
    toast({ title: t("leases.formula.saved"), description: formulaCreationUnit.unitCode });
  };

  const handleSave = async () => {
    if (savingLease) return;
    setSaveError(null);
    const primaryRow = unitRows.find(isMainRow);
    const totalR = unitRows.reduce((s, r) => s + (r.rentShare ?? 0), 0);
    const totalC = unitRows.reduce((s, r) => s + (r.chargesShare ?? 0), 0);
    if (!validateStepOne() || !primaryRow) {
      setStep(1);
      return;
    }
    if (!validateStepTwo()) {
      setStep(2);
      setTenantSubView("workspace");
      return;
    }
    if (deposit.error) {
      setStep(3);
      return;
    }
    const dupCheck = new Set(unitRows.map(r => r.unitId));
    if (dupCheck.size !== unitRows.length) {
      toast({ title: "Validation Error", description: "Duplicate units in the table.", variant: "destructive" });
      return;
    }
    // Derived lease-level dates from the per-unit rows.
    const derivedStart = unitRows.map(r => r.startDate).sort()[0];
    const anyOpen = unitRows.some(r => !r.endDate);
    const derivedEnd = anyOpen
      ? ""
      : unitRows.map(r => r.endDate as string).sort().slice(-1)[0];
    const rowDateChecks = unitRows.flatMap(r =>
      r.endDate
        ? [{ earlier: r.startDate, later: r.endDate, message: t("validation.dates.endBeforeStart") }]
        : []
    );
    const dateErrors = validateDateOrder([
      ...rowDateChecks,
      { earlier: form.advancePaymentDate, later: form.advanceAllocationStartDate, message: t("validation.dates.allocationStartBeforePayment") },
    ]);
    if (dateErrors.length > 0) {
      toast({ title: t("validation.dates.title"), description: dateErrors.join(" "), variant: "destructive" });
      return;
    }
    if (!Number.isInteger(form.dueDayOfMonth) || form.dueDayOfMonth < 1 || form.dueDayOfMonth > 28) {
      setErrors(prev => ({ ...prev, dueDayOfMonth: t("leases.dueDayRequired") }));
      toast({ title: "Validation Error", description: t("leases.dueDayRequired"), variant: "destructive" });
      return;
    }
    for (const row of unitRows) {
      const u = units.find(uu => uu.id === row.unitId);
      if (!u || getMonthlyRentForMonths(u, form.rentFormula) == null) {
        setStep(1);
        toast({ title: "Validation Error", description: "Selected rent formula is not available for every unit. Pick a formula common to all units.", variant: "destructive" });
        return;
      }
    }
    const effectiveUnitId = primaryRow.unitId;
    const draft: DraftAssignment[] = unitRows.map(r => ({
      unitId: r.unitId,
      startDate: r.startDate,
      endDate: r.endDate,
      rentShare: r.rentShare,
      chargesShare: r.chargesShare,
    }));
    const unitsValidation = validateLeaseUnits(
      null,
      form.propertyId,
      draft,
      { monthlyRent: totalR, monthlyCharges: totalC },
      integrityState,
      { startDate: derivedStart, endDate: derivedEnd || null },
    );
    if (!unitsValidation.allowed) {
      setStep(1);
      toast({
        title: "Unit assignments blocked",
        description: unitsValidation.blockers.map(b => b.message).join(". "),
        variant: "destructive",
      });
      return;
    }
    if (unitsValidation.warnings.length > 0) {
      toast({
        title: "Lease saved with warnings",
        description: unitsValidation.warnings.map(w => w.message).join(". "),
      });
    }
    const formToPersist = {
      ...form,
      ...leaseTenantFields(form),
      depositOrGuaranteeAmount: deposit.amount,
      startDate: derivedStart,
      endDate: derivedEnd,
      unitId: effectiveUnitId,
      monthlyRent: totalR,
      monthlyCharges: form.pricingMode === "all-inclusive" ? 0 : totalC,
      chargesBillingMode:
        form.pricingMode === "separated"
          ? (form.chargesBillingMode ?? "provision-reconciled")
          : "flat-rate",
    };
    const receivableAssignments = unitRows.map(r => ({
      unitId: r.unitId,
      rentShare: r.rentShare,
      chargesShare: form.pricingMode === "all-inclusive" ? 0 : r.chargesShare,
      startDate: r.startDate,
      endDate: r.endDate,
    }));
    let created: Lease;
    setSavingLease(true);
    try {
      created = await addLease(
        { ...formToPersist },
        {
          receivableAssignments,
          historicalPaidBackfill: historicalBackfillPreview.count > 0,
        },
      );
    } catch (error) {
      const message = errorMessage(error, t("leases.saveRetry"));
      setSaveError(message);
      toast({ title: t("leases.saveFailed"), description: message, variant: "destructive" });
      return;
    } finally {
      setSavingLease(false);
    }
    toast({ title: "Lease added" });
    onOpenChange(false);
    onCreated?.(created);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="wide">
        <DialogHeader>
          <DialogTitle>{t("leases.add")}</DialogTitle>
        </DialogHeader>
        {saveError && (
          <div role="alert" className="break-words rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            <p className="font-medium">{t("leases.saveFailed")}</p>
            <p>{saveError}</p>
          </div>
        )}
          <ol ref={stepsRef} className="flex items-start gap-1 sm:gap-2">
            {[
              { number: 1, label: t("leases.wizard.leaseDetails") },
              { number: 2, label: t("leases.wizard.tenantDetails") },
              { number: 3, label: t("leases.wizard.terms") },
            ].map(({ number, label }) => {
              const isCurrent = step === number;
              const isComplete = step > number;
              return (
                <li key={number} className={isCurrent ? "flex-1" : "sm:flex-1"}>
                  <button
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => setStep(number)}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-md border px-2 py-2 sm:px-3 text-left text-sm transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                      isCurrent
                        ? "border-primary/40 bg-primary/5 text-foreground"
                        : isComplete
                          ? "border-border bg-muted/40 text-foreground"
                          : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                        isCurrent || isComplete
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted text-muted-foreground"
                      }`}
                    >
                      {number}
                    </span>
                    <span className={isCurrent ? "" : "sr-only sm:not-sr-only"}>{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        <div className="space-y-4 mt-3">
          {step === 1 && (<>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("leases.leaseReference")} required error={!form.leaseReference.trim() && errors.leaseReference}>
              <Input value={form.leaseReference} aria-invalid={!form.leaseReference.trim() && !!errors.leaseReference} onChange={e => setForm(f => ({ ...f, leaseReference: e.target.value }))} placeholder="e.g. BAIL-PAR-003" />
            </FormField>
            <FormField label={t("leases.property")} required error={errors.propertyId}>
              <Select
                value={form.propertyId}
                disabled={!!prefillPropertyId}
                onValueChange={v => {
                  const defaultRow = buildDefaultUnitRowForProperty(v, unitRows[0]);
                  setForm(f => ({
                    ...f,
                    propertyId: v,
                    unitId: defaultRow.unitId,
                    rentFormula: 1,
                    hasAdvancePayment: false,
                    advancePaymentAmount: null,
                    advancePaymentDate: null,
                    advanceAllocationMethod: null,
                    advanceAppliedTo: null,
                    advanceAllocationStartDate: null,
                    advanceAllocationDurationMonths: null,
                    fixedMonthlyReductionAmount: null,
                  }));
                  setUnitRows([defaultRow]);
                  setFormulaDraftOpen(false);
                  setErrors(prev => ({ ...prev, propertyId: undefined, units: undefined }));
                }}
              >
                <SelectTrigger aria-invalid={!!errors.propertyId}><SelectValue placeholder={t("leases.selectProperty")} /></SelectTrigger>
                <SelectContent>{properties.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
          </div>
          {/* Unified units table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <Label>{t("leases.units.title")} *</Label>
                {errors.units && (missingMain || !unitRows.length) && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{missingMain ? t("leases.mainRequired") : t("common.mandatoryField")}</p>}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!form.propertyId}
                onClick={addUnitRow}
              >
                <Plus className="h-3.5 w-3.5 mr-1" />{t("leases.addUnit")}
              </Button>
            </div>
            {unitRows.length === 0 ? (
              <p className="text-xs text-muted-foreground italic px-3 py-4 text-center">{t("leases.units.empty")}</p>
            ) : (
              <LeaseUnitFields rows={unitRows} units={formUnits} property={selectedProperty}
                allInclusive={allInclusive} onUpdate={updateUnitRow} onRemove={removeUnitRow} showErrors={!!errors.units} />
            )}
            {unitDateConflictMessages.length > 0 && (
              <div className="mt-2 rounded border border-destructive/30 bg-destructive/5 p-2">
                <div className="flex items-start gap-2 text-xs text-destructive">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div>
                    <p className="font-medium">{t("leases.unitChecks")}</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {unitDateConflictMessages.map(message => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
            {historicalBackfillPreview.count > 0 && (
              <div className="mt-2 rounded-md border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">
                      {t(historicalBackfillPreview.count === 1 ? "leases.historicalPaid.one" : "leases.historicalPaid.many").replace("{count}", String(historicalBackfillPreview.count))}
                    </p>
                    <p className="mt-1 text-xs">
                      {t("leases.historicalPaid.description")}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <div className="min-w-0">
              <Label className="mb-2 flex h-5 items-center">{t("leases.pricingMode")}</Label>
              <Select
                value={form.pricingMode ?? "separated"}
                onValueChange={v => {
                  const mode = v as "separated" | "flat-charges" | "all-inclusive";
                  setForm(f => ({ ...f, pricingMode: mode }));
                  if (mode === "all-inclusive") {
                    setUnitRows(prev => prev.map(r => ({ ...r, chargesShare: 0 })));
                  } else {
                    setUnitRows(prev => prev.map(r => {
                      const u = units.find(uu => uu.id === r.unitId);
                      return { ...r, chargesShare: u?.baseCharges ?? 0 };
                    }));
                  }
                }}
              >
                <SelectTrigger aria-label={t("leases.pricingMode")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="separated">{t("leases.pricingMode.separated")}</SelectItem>
                  <SelectItem value="flat-charges">{t("leases.pricingMode.flatCharges")}</SelectItem>
                  <SelectItem value="all-inclusive">{t("leases.pricingMode.allInclusive")}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                {form.pricingMode === "all-inclusive"
                  ? t("leases.pricingMode.allInclusiveHelp")
                  : form.pricingMode === "flat-charges"
                    ? t("leases.pricingMode.flatChargesHelp")
                    : t("leases.pricingMode.separatedHelp")}
              </p>
            </div>
            <div className="flex-1 min-w-0">
              <Label className="mb-2 flex h-5 items-center">{t("leases.formula")} *</Label>
              <Select
                value={String(form.rentFormula)}
                disabled={commonTiers.length === 0 && !formulaCreationUnit}
                onValueChange={(raw) => {
                  if (raw === "__new_formula__") {
                    openFormulaDraft();
                    return;
                  }
                  applyRentFormula(Number(raw) as RentFormula);
                }}
              >
                <SelectTrigger aria-label={t("leases.formula")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {commonTiers.length === 0 && (
                    <SelectItem value="1" disabled>{t("leases.formula.notAvailable")}</SelectItem>
                  )}
                  {commonTiers.map(tier => (
                    <SelectItem key={tier.durationMonths} value={String(tier.durationMonths)}>
                      {tier.durationMonths === 1
                        ? t("leases.formula.monthly")
                        : `${tier.durationMonths} months`}
                    </SelectItem>
                  ))}
                  <SelectSeparator />
                  <SelectItem value="__new_formula__" disabled={!formulaCreationUnit}>
                    <span className="flex items-center gap-2">
                      <Plus className="h-3.5 w-3.5" />
                      {t("leases.formula.new")}
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
              {commonTiers.length === 0 && !formulaCreationUnit && (
                <p className="text-xs text-muted-foreground mt-1">{t("leases.formula.requiresCommonTiers")}</p>
              )}
              {formulaDraftOpen && (
                <div className="mt-3 rounded-md border bg-muted/20 p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="text-xs">{t("units.advancePeriodMonths")}</Label>
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        value={formulaDraft.durationMonths}
                        onChange={event => setFormulaDraft(draft => ({ ...draft, durationMonths: event.target.value }))}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">{t("units.monthlyRent")} ({selectedProperty?.currencyCode ?? ""})</Label>
                      <Input
                        type="number"
                        min={0}
                        value={formulaDraft.monthlyRent}
                        onChange={event => setFormulaDraft(draft => ({ ...draft, monthlyRent: event.target.value }))}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">{t("units.totalForPeriod")}</Label>
                      <div className="mt-1 flex h-8 items-center justify-end rounded-md border bg-background px-2 text-sm text-muted-foreground">
                        {formulaDraftTotal == null
                          ? "—"
                          : fmtCurrency(formulaDraftTotal, selectedProperty?.currencyCode, selectedProperty?.locale)}
                      </div>
                    </div>
                    <div className="flex items-end justify-end gap-2">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setFormulaDraftOpen(false)}>
                        {t("action.cancel")}
                      </Button>
                      <Button type="button" size="sm" onClick={saveFormulaDraft}>
                        {t("action.save")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          </>)}

          {step === 2 && (
            <div className="space-y-4">
              {(() => {
                const attachedIds = [form.primaryTenantId, ...form.coTenantIds].filter(Boolean);
                const attachAsPrimary = (id: string) => {
                  setForm(f => {
                    if (!f.primaryTenantId) return { ...f, primaryTenantId: id };
                    if (f.primaryTenantId === id || f.coTenantIds.includes(id)) return f;
                    return { ...f, coTenantIds: [...f.coTenantIds, id] };
                  });
                  setPendingExistingTenantId("");
                };
                const removeAttached = (id: string) => {
                  setForm(f => {
                    if (f.primaryTenantId === id) {
                      const [next, ...rest] = f.coTenantIds;
                      return { ...f, primaryTenantId: next ?? "", coTenantIds: rest ?? [] };
                    }
                    return { ...f, coTenantIds: f.coTenantIds.filter(x => x !== id) };
                  });
                };
                const availableExisting = tenants.filter(tt => !attachedIds.includes(tt.id));
                return (
                  <>
                    {tenantSubView === "workspace" && (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <Label className="text-sm">{t("leases.tenant")} *</Label>
                            {errors.primaryTenantId && <p className="mt-1 text-xs font-medium text-destructive">{errors.primaryTenantId}</p>}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {attachedIds.length > 0 && availableExisting.length > 0 && !pendingExistingTenantId && (
                              <Button type="button" variant="outline" size="sm" onClick={() => setPendingExistingTenantId("__select__")}>
                                <Plus className="h-4 w-4 mr-1" />
                                {t("tenants.add")}
                              </Button>
                            )}
                            <Button type="button" size="sm" onClick={() => setTenantSubView("create")}>
                              <Plus className="h-4 w-4 mr-1" />
                              {t("leases.wizard.createNewTenant")}
                            </Button>
                          </div>
                        </div>
                        <div className="divide-y">
                          {attachedIds.map(id => {
                            const tt = tenants.find(x => x.id === id);
                            const name = tt ? getTenantFullName(tt) : "—";
                            return (
                              <div key={id} className="flex items-center justify-between gap-3 py-2">
                                <div className="min-w-0 [overflow-wrap:anywhere]">
                                  <p className="font-medium">{name}</p>
                                  <p className="text-sm text-muted-foreground">{tt?.email}</p>
                                </div>
                                <Button variant="ghost" size="icon" aria-label={t("leases.removeTenant") + ": " + name}
                                  title={t("leases.removeTenant")} onClick={() => removeAttached(id)}>
                                  <XIcon className="h-4 w-4" />
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                        {(attachedIds.length === 0 || !!pendingExistingTenantId) && (
                          <Select value="" onValueChange={v => {
                            if (v) attachAsPrimary(v);
                            setErrors(prev => ({ ...prev, primaryTenantId: undefined }));
                          }} disabled={availableExisting.length === 0}>
                            <SelectTrigger aria-label={t("leases.tenant")} aria-invalid={!!errors.primaryTenantId}>
                              <SelectValue placeholder={t("leases.selectTenant")} />
                            </SelectTrigger>
                            <SelectContent>
                              {availableExisting.map(tt => (
                                <SelectItem key={tt.id} value={tt.id}>{getTenantFullName(tt)}{tt.email ? " · " + tt.email : ""}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </>
                    )}

                    {tenantSubView === "create" && (
                      <div className="space-y-3">
                        <Label className="text-sm">{t("leases.wizard.createNewTenant")}</Label>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <FormField label={t("tenants.firstName")} required error={tenantErrors.firstName}>
                            <Input value={tenantForm.firstName} aria-invalid={!!tenantErrors.firstName} onChange={e => setTenantForm(f => ({ ...f, firstName: e.target.value }))} />
                          </FormField>
                          <FormField label={t("tenants.lastName")} required error={tenantErrors.lastName}>
                            <Input value={tenantForm.lastName} aria-invalid={!!tenantErrors.lastName} onChange={e => setTenantForm(f => ({ ...f, lastName: e.target.value }))} />
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <FormField label={t("tenants.email")} required error={tenantErrors.email}>
                            <Input type="email" value={tenantForm.email} aria-invalid={!!tenantErrors.email} onChange={e => setTenantForm(f => ({ ...f, email: e.target.value }))} />
                          </FormField>
                          <div><Label className="text-xs">{t("tenants.phone")}</Label><Input value={tenantForm.phone} onChange={e => setTenantForm(f => ({ ...f, phone: e.target.value }))} /></div>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div><Label className="text-xs">{t("tenants.dateOfBirth")}</Label><DateInput value={tenantForm.dateOfBirth ?? ""} onChange={value => setTenantForm(f => ({ ...f, dateOfBirth: value || null }))} /></div>
                          <div><Label className="text-xs">{t("filter.status")} *</Label>
                            <Select value={tenantForm.status} onValueChange={v => setTenantForm(f => ({ ...f, status: v as TenantStatus }))}>
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>{TENANT_STATUSES.map(s => <SelectItem key={s.value} value={s.value}><StatusBadge status={s.value} /></SelectItem>)}</SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div><Label className="text-xs">{t("tenants.identificationNumber")}</Label><Input value={tenantForm.identificationNumber ?? ""} onChange={e => setTenantForm(f => ({ ...f, identificationNumber: e.target.value || null }))} /></div>
                        <div><Label className="text-xs">{t("tenants.currentAddress")}</Label><Textarea value={tenantForm.currentAddress ?? ""} onChange={e => setTenantForm(f => ({ ...f, currentAddress: e.target.value || null }))} rows={2} /></div>
                        <div><Label className="text-xs">{t("common.notes")}</Label><Textarea value={tenantForm.notes} onChange={e => setTenantForm(f => ({ ...f, notes: e.target.value }))} rows={2} /></div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {step === 3 && (<>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("leases.primaryTenant")} required>
              <Select value={form.primaryTenantId} onValueChange={v => setForm(f => ({ ...f, primaryTenantId: v }))} disabled={true}>
                <SelectTrigger><SelectValue placeholder={t("leases.selectTenant")} /></SelectTrigger>
                <SelectContent>{tenants.map(tt => <SelectItem key={tt.id} value={tt.id}>{getTenantFullName(tt)}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
            <FormField label={t("leases.status")} required>
              <Select value={form.lifecycleStage} onValueChange={v => setForm(f => ({ ...f, lifecycleStage: v as LifecycleStage }))}>
                <SelectTrigger><StatusBadge status={form.lifecycleStage} /></SelectTrigger>
                <SelectContent>{LEASE_STAGES.map(s => <SelectItem key={s.value} value={s.value} textValue={s.label}><StatusBadge status={s.value} /></SelectItem>)}</SelectContent>
              </Select>
              <StatusTransitionAlert validation={null} />
            </FormField>
          </div>
          <FormField label={t("leases.dueDay")} required error={errors.dueDayOfMonth}>
            <Input
              type="number"
              min={1}
              max={28}
              placeholder="1–28"
              aria-invalid={!!errors.dueDayOfMonth}
              value={form.dueDayOfMonth > 0 ? form.dueDayOfMonth : ""}
              onChange={e => {
                const dueDayOfMonth = Number(e.target.value);
                setForm(f => ({ ...f, dueDayOfMonth }));
                if (Number.isInteger(dueDayOfMonth) && dueDayOfMonth >= 1 && dueDayOfMonth <= 28) {
                  setErrors(prev => ({ ...prev, dueDayOfMonth: undefined }));
                }
              }}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("leases.deposit")} error={deposit.error && t(deposit.error)}>
              <div className="flex items-center gap-1">
                <Input
                  inputMode="decimal"
                  value={depositText}
                  onChange={e => setDepositText(e.target.value)}
                />
                <span className="text-xs text-muted-foreground">
                  {selectedProperty ? getCurrencySymbol(selectedProperty.currencyCode) : ""}
                </span>
              </div>
            </FormField>
            <div>
              <Label>{t("leases.noticePeriod")}</Label>
              {(() => {
                const parsed = parseNoticeText(form.noticePeriodText);
                const setNotice = (value: string, unit: NoticeUnit) => {
                  setForm(f => ({ ...f, noticePeriodText: serializeNotice(value, unit) }));
                };
                return (
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      className="w-24"
                      value={parsed.value}
                      onChange={e => setNotice(e.target.value, parsed.unit)}
                    />
                    <Select value={parsed.unit} onValueChange={v => setNotice(parsed.value, v as NoticeUnit)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="days">{t("amendments.noticeUnit.days")}</SelectItem>
                        <SelectItem value="weeks">{t("amendments.noticeUnit.weeks")}</SelectItem>
                        <SelectItem value="months">{t("amendments.noticeUnit.months")}</SelectItem>
                        <SelectItem value="years">{t("amendments.noticeUnit.years")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                );
              })()}
            </div>
          </div>
          <FormField label={t("leases.signedDate")}><DateInput value={form.signedDate ?? ""} onChange={value => setForm(f => ({ ...f, signedDate: value || null }))} /></FormField>
          <FormField label={t("common.notes")}><Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} /></FormField>
          </>)}
        </div>
        <DialogFooter>
          {step === 2 && tenantSubView === "create" ? (
            <>
              <Button variant="outline" onClick={() => { setTenantForm({ ...emptyTenantForm }); setTenantSubView("workspace"); }}>{t("action.cancel")}</Button>
              <Button
                onClick={async () => {
                  if (!validateInlineTenant()) {
                    toast({ title: "Validation Error", description: t("common.fixHighlightedFields"), variant: "destructive" });
                    return;
                  }
                  if (tenantForm.dateOfBirth) {
                    const today = localTodayISO();
                    const dateErrors = validateDateOrder([
                      { earlier: tenantForm.dateOfBirth, later: today, message: t("validation.dates.dateOfBirthInFuture") },
                    ]);
                    if (dateErrors.length > 0) {
                      toast({ title: t("validation.dates.title"), description: dateErrors.join(" "), variant: "destructive" });
                      return;
                    }
                  }
                  let created;
                  try {
                    created = await addTenantPersisted(tenantForm);
                  } catch (err) {
                    toast({ title: t("common.validationError"), description: err instanceof Error ? err.message : "Tenant could not be saved.", variant: "destructive" });
                    return;
                  }
                  setForm(f => {
                    if (!f.primaryTenantId) return { ...f, primaryTenantId: created.id };
                    if (f.primaryTenantId === created.id || f.coTenantIds.includes(created.id)) return f;
                    return { ...f, coTenantIds: [...f.coTenantIds, created.id] };
                  });
                  setTenantForm({ ...emptyTenantForm });
                  setTenantErrors({});
                  toast({ title: "Tenant created", description: getTenantFullName(created) });
                  setTenantSubView("workspace");
                }}
              >
                {t("action.saveTenant")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>{t("action.cancel")}</Button>
              {step > 1 && (
                <Button variant="outline" onClick={() => setStep(s => s - 1)}>{t("action.back")}</Button>
              )}
              {step < 3 ? (
                <Button
                  onClick={() => {
                    if (step === 1 && !validateStepOne()) return;
                    if (step === 2 && !validateStepTwo()) return;
                    setStep(s => s + 1);
                  }}
                >
                  {t("action.next")}
                </Button>
              ) : (
                <Button onClick={handleSave} disabled={savingLease}>{t("leases.add")}</Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
