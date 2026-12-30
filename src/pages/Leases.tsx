import { NoResults } from "@/components/shared/NoResults";
import { inLeaseView, leaseView, leaseViews } from "@/lib/portfolioFollowUp";
import { ListHeader } from "@/components/shared/ListHeader";
import { RecordTable } from "@/components/shared/RecordTable";
import { matchesRecord } from "@/lib/recordSearch";
import { useState, useMemo } from "react";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { useBusinessNow } from "@/hooks/use-business-now";
import { isLeaseEndingWithinDays } from "@/lib/leaseExpiry";
import { useAppData } from "@/context/AppContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { FileText, Pencil, Bell, Clock, CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { GuaranteeStatusBadge } from "@/components/shared/GuaranteeStatusBadge";
import { GUARANTEE_DISPLAY } from "@/lib/guaranteeStatus";
import { EmptyState } from "@/components/shared/EmptyState";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { formatCurrency, formatDate } from "@/lib/formatters";
import { formatMoneyGroups } from "@/lib/money";
import { groupReceivableBalances } from "@/lib/receivableBalances";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelectFilter } from "@/components/ui/multi-select-filter";
import { LEASE_STATUS_ICONS, PROPERTY_ICON } from "@/lib/filterIcons";
import { FileCheck } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

import { Lease, LifecycleStage, LeaseStatus, RentFormula, TenantStatus, Tenant, getTenantFullName, getLeaseStatus, GUARANTEE_TYPE_LABELS, isAncillaryUnitType } from "@/types";
import { X as XIcon } from "lucide-react";
import type { TranslationKey } from "@/i18n/translations";
import { Badge } from "@/components/ui/badge";
import { useSettings } from "@/context/SettingsContext";
import { useIntegrityState } from "@/hooks/use-integrity-state";
import { canChangeLeaseStatus } from "@/lib/integrity/leaseIntegrity";
import { validateLeaseUnits, type DraftAssignment } from "@/lib/integrity/leaseUnitAssignmentIntegrity";
import { StatusTransitionAlert } from "@/components/shared/StatusTransitionAlert";
import { OverrideConfirmDialog } from "@/components/shared/OverrideConfirmDialog";
import { useOverrideHistory } from "@/context/OverrideContext";
import type { ValidationResult } from "@/lib/integrity/types";
import { getAllRentTiers, getMonthlyRentForMonths } from "@/lib/rentTiers";
import { formatCurrency as fmtCurrency, getCurrencySymbol } from "@/lib/formatters";
import { useTableSort, sortRows } from "@/hooks/use-table-sort";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { usePagination } from "@/hooks/use-pagination";
import { TablePagination } from "@/components/common/TablePagination";
import { LeaseEditDialog } from "@/components/leases/LeaseEditDialog";
import { displayedMonthlyTotal } from "@/lib/leaseBillingDisplay";
import { LeaseAddDialog } from "@/components/leases/LeaseAddDialog";
import { cn } from "@/lib/utils";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";

const LEASE_STAGES: { value: LifecycleStage; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "pending-signature", label: "Pending Signature" },
  { value: "signed", label: "Signed" },
  { value: "active", label: "Active" },
  { value: "ended", label: "Ended" },
  { value: "terminated", label: "Terminated" },
];

const LEASE_STATUS_FILTERS = [
  { value: "draft", label: "status.draft" },
  { value: "pending-signature", label: "status.pendingSignature" },
  { value: "signed", label: "status.signed" },
  { value: "active", label: "status.active" },
  { value: "under-notice", label: "status.underNotice" },
  { value: "overdue-end", label: "status.overdueEnd" },
  { value: "ended", label: "status.ended" },
  { value: "terminated", label: "status.terminated" },
] as const;

type LeaseFormData = Omit<Lease, "id" | "createdAt" | "updatedAt">;
type TenantFormData = Omit<Tenant, "id" | "createdAt" | "updatedAt">;

const TENANT_STATUSES: { value: TenantStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "applicant", label: "Applicant" },
  { value: "former", label: "Former" },
];

const ALLOWED_TRANSITIONS: Record<LifecycleStage, LifecycleStage[]> = {
  draft: ["draft", "pending-signature"],
  "pending-signature": ["pending-signature", "draft", "signed"],
  signed: ["signed", "pending-signature", "active", "terminated"],
  active: ["active", "ended", "terminated"],
  ended: ["ended", "terminated"],
  terminated: ["terminated"],
};

export default function Leases() {
  const mobile = useIsMobile();
  const businessNow = useBusinessNow();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = leaseView(params.get("followUp"));
  const { leases, tenants, units, properties, leaseUnitAssignments, addLease, updateLeasePersisted, updateLeaseWithAssignmentsPersisted, getActiveLease, getGuaranteeByLease, getLeaseAssignments, getAncillaryLeaseUnits, getReceivableItemsByLease } = useAppData();
  const { toast } = useToast();
  const { t } = useSettings();
  const canWrite = usePortfolioWriteAccess();
  const integrityState = useIntegrityState();
  const { addOverride } = useOverrideHistory();
  const [overrideDialogOpen, setOverrideDialogOpen] = useState(false);
  const [pendingOverrideValidation, setPendingOverrideValidation] = useState<ValidationResult | null>(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterProperty, setFilterProperty] = useState<string[]>([]);
  const [filterEndingSoon, setFilterEndingSoon] = useState(false);
  const [filterUnderNotice, setFilterUnderNotice] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingLease, setEditingLease] = useState<Lease | null>(null);

  type LSortKey = "reference" | "tenant" | "unit" | "formula" | "status" | "guarantee" | "start" | "end" | "total" | "receivables";
  const { sort, toggle } = useTableSort<LSortKey>();

  const emptyForm: LeaseFormData = {
    leaseReference: "", propertyId: properties[0]?.id ?? "", unitId: "", primaryTenantId: "",
    coTenantIds: [], lifecycleStage: "draft", startDate: "", endDate: "",
    monthlyRent: 0, monthlyCharges: 0, dueDayOfMonth: 0,
    depositOrGuaranteeAmount: null, noticePeriodText: "3 months",
    signedDate: null, notes: "", rentFormula: 1,
    noticeGiven: false, noticeDate: null, intendedMoveOutDate: null, terminationReason: null,
    moveInScheduledDate: null, moveInActualDate: null, moveInMeterReading: null, moveInWaterMeterReading: null,
    moveInChecklist: { leaseSigned: false, firstPaymentReceived: false, guaranteeConfirmed: false, keysHandedOver: false, meterReadingCaptured: false, tenantDocumentsComplete: false },
    moveOutScheduledDate: null, moveOutActualDate: null, moveOutMeterReading: null, moveOutWaterMeterReading: null,
    moveOutChecklist: { noticeConfirmed: false, moveOutDateConfirmed: false, keysReturned: false, moveOutMeterReadingCaptured: false, balanceReviewed: false, guaranteeReviewCompleted: false },
    moveOutNotes: "", keyHandoverCount: 0, keyReturnCount: 0, returnStatus: null, returnNotes: "",
    hasAdvancePayment: false, advancePaymentAmount: null, advancePaymentDate: null,
    advanceAllocationMethod: null, advanceAppliedTo: null, advanceAllocationStartDate: null,
    advanceAllocationDurationMonths: null, fixedMonthlyReductionAmount: null,
    advanceCycleLeadDays: 15,
    chargesBillingMode: "provision-reconciled",
  };
  const [form, setForm] = useState<LeaseFormData>({ ...emptyForm });
  // Unified rows for every unit attached to this lease. The first main unit
  // (derived from unit type) becomes the legacy `lease.unitId` fallback.
  // Lease totals (`form.monthlyRent` / `monthlyCharges`) are derived from the
  // sum of these rows on save.
  type UnitRow = {
    unitId: string;
    rentShare: number;
    chargesShare: number;
  };
  const [unitRows, setUnitRows] = useState<UnitRow[]>([]);
  const isMainRow = (row: Pick<UnitRow, "unitId">) => {
    const unit = units.find(u => u.id === row.unitId);
    return !!unit && !isAncillaryUnitType(unit.unitType);
  };

  const emptyTenantForm: TenantFormData = {
    kind: "individual",
    firstName: "", lastName: "", email: "", phone: "",
    dateOfBirth: null, identificationNumber: null, currentAddress: null,
    status: "active", notes: "",
    companyName: null, legalForm: null, registrationNumber: null, vatNumber: null,
    contactFirstName: null, contactLastName: null, contactRole: null,
  };
  const [tenantForm, setTenantForm] = useState<TenantFormData>({ ...emptyTenantForm });
  const [step, setStep] = useState(1);
  const [tenantMode, setTenantMode] = useState<"existing" | "new">("existing");
  // ID being selected in the "Add existing tenant" sub-panel (not yet attached).
  const [pendingExistingTenantId, setPendingExistingTenantId] = useState<string>("");

  const openAdd = () => {
    if (!canWrite) return;
    if (properties.length === 0) {
      toast({ title: t("common.validationError"), description: "Create a property before adding leases.", variant: "destructive" });
      navigate("/properties");
      return;
    }
    if (units.length === 0) {
      toast({ title: t("common.validationError"), description: "Create a unit before adding leases.", variant: "destructive" });
      navigate("/units");
      return;
    }
    setEditingLease(null);
    setForm({ ...emptyForm });
    setTenantForm({ ...emptyTenantForm });
    setUnitRows([]);
    setStep(1);
    setTenantMode(tenants.length > 0 ? "existing" : "new");
    setPendingExistingTenantId("");
    setSheetOpen(true);
  };
  const openEdit = (l: Lease) => {
    if (!canWrite) return;
    setEditingLease(l);
    const { id, createdAt, updatedAt, ...rest } = l;
    setForm(rest);
    const today = propertyBusinessDateISO(properties.find(property => property.id === l.propertyId));
    const all = getLeaseAssignments(l.id)
      .filter(a => !a.endDate || a.endDate >= today)
      .sort((a, b) => Number(isMainRow(b)) - Number(isMainRow(a)));
    const rows: UnitRow[] = all.map(a => ({
      unitId: a.unitId,
      rentShare: a.rentShare ?? 0,
      chargesShare: a.chargesShare ?? 0,
    }));
    // Fallback: ensure the lease's main unit is present even if assignments
    // weren't migrated yet.
    if (!rows.some(isMainRow) && l.unitId) {
      rows.unshift({
        unitId: l.unitId,
        rentShare: l.monthlyRent,
        chargesShare: l.monthlyCharges,
      });
    }
    setUnitRows(rows);
    setSheetOpen(true);
  };

  // Status transition validation for the form
  const statusValidation = useMemo(() => {
    if (!editingLease || form.lifecycleStage === editingLease.lifecycleStage) return null;
    return canChangeLeaseStatus(editingLease.id, form.lifecycleStage, integrityState);
  }, [editingLease, form.lifecycleStage, integrityState]);

  const availableStatuses = useMemo(() => {
    if (!editingLease) return LEASE_STAGES; // new lease: all stages
    const allowed = ALLOWED_TRANSITIONS[editingLease.lifecycleStage] || [editingLease.lifecycleStage];
    return LEASE_STAGES.filter(s => allowed.includes(s.value));
  }, [editingLease]);

  const executeLeaseSave = async () => {
    // Derive lease-level totals + primary unit id from the rows table.
    const primaryRow = unitRows.find(isMainRow);
    const totalRent = unitRows.reduce((s, r) => s + (r.rentShare ?? 0), 0);
    const totalCharges = unitRows.reduce((s, r) => s + (r.chargesShare ?? 0), 0);
    const formToPersist = {
      ...form,
      unitId: primaryRow?.unitId ?? form.unitId,
      monthlyRent: totalRent,
      monthlyCharges: totalCharges,
    };
    if (editingLease) {
      try {
        await updateLeaseWithAssignmentsPersisted({ ...editingLease, ...formToPersist }, unitRows.map(row => ({
          unitId: row.unitId, rentShare: row.rentShare, chargesShare: row.chargesShare,
          startDate: form.startDate,
        })));
      } catch (error) {
        toast({ title: "Lease could not be saved", description: error instanceof Error ? error.message : String(error), variant: "destructive" });
        return;
      }
      toast({ title: "Lease updated" });
    } else {
      let created: Lease;
      try {
        created = await addLease({ ...formToPersist }, { receivableAssignments: unitRows.map(r => ({
          unitId: r.unitId,
          rentShare: r.rentShare,
          chargesShare: r.chargesShare,
          startDate: form.startDate,
          endDate: null,
        })) });
      } catch (error) {
        toast({ title: "Lease could not be saved", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
        return;
      }
      toast({ title: "Lease added" });
      navigate(`/leases/${created.id}`);
    }
    setSheetOpen(false);
  };

  const handleSave = () => {
    // Derive primary unit + totals from the rows (single source of truth).
    const primaryRow = unitRows.find(isMainRow);
    const totalRent = unitRows.reduce((s, r) => s + (r.rentShare ?? 0), 0);
    const totalCharges = unitRows.reduce((s, r) => s + (r.chargesShare ?? 0), 0);
    if (unitRows.length === 0 || !primaryRow || !primaryRow.unitId) {
      toast({ title: "Validation Error", description: "Add at least one residential or main commercial unit.", variant: "destructive" });
      return;
    }
    if (unitRows.some(r => !r.unitId)) {
      toast({ title: "Validation Error", description: "Every row in Units must have a unit selected.", variant: "destructive" });
      return;
    }
    if (unitRows.filter(isMainRow).length === 0) {
      toast({ title: "Validation Error", description: "At least one selected unit must be residential or main commercial.", variant: "destructive" });
      return;
    }
    const dupCheck = new Set(unitRows.map(r => r.unitId));
    if (dupCheck.size !== unitRows.length) {
      toast({ title: "Validation Error", description: "Duplicate units in the table.", variant: "destructive" });
      return;
    }
    const effectiveUnitId = primaryRow.unitId;
    if (editingLease) {
      if (!form.leaseReference.trim() || !form.propertyId || !form.primaryTenantId || !form.startDate || !form.endDate) {
        toast({ title: "Validation Error", description: "Reference, property, unit, tenant, start date, and end date are required.", variant: "destructive" });
        return;
      }
    } else {
      if (!form.leaseReference.trim() || !form.propertyId || !form.startDate || !form.endDate) {
        toast({ title: "Validation Error", description: "Reference, property, unit, start date, and end date are required.", variant: "destructive" });
        return;
      }
      if (!form.primaryTenantId) {
        toast({ title: "Validation Error", description: "Please attach at least one tenant to the lease.", variant: "destructive" });
        return;
      }
    }
    // Every selected unit must support the chosen rent formula.
    for (const row of unitRows) {
      const u = units.find(uu => uu.id === row.unitId);
      if (!u || getMonthlyRentForMonths(u, form.rentFormula) == null) {
        toast({ title: "Validation Error", description: "Selected rent formula is not available for every unit. Pick a formula common to all units.", variant: "destructive" });
        return;
      }
    }
    // Validate status transition
    if (editingLease && form.lifecycleStage !== editingLease.lifecycleStage) {
      const validation = canChangeLeaseStatus(editingLease.id, form.lifecycleStage, integrityState);
      if (!validation.allowed) {
        if (validation.overrideAllowed) {
          setPendingOverrideValidation(validation);
          setOverrideDialogOpen(true);
          return;
        }
        toast({ title: "Status change blocked", description: validation.blockers.map(b => b.message).join(". "), variant: "destructive" });
        return;
      }
      // Show warning toast if allowed but has warnings
      if (validation.warnings.length > 0) {
        toast({ title: "Lease saved with warnings", description: validation.warnings.map(w => w.message).join(". ") });
      }
    }
    if (form.lifecycleStage === "active") {
      const existing = getActiveLease(effectiveUnitId);
      if (existing && existing.id !== editingLease?.id) {
        toast({ title: "Conflict", description: `Unit already has an active lease: ${existing.leaseReference}`, variant: "destructive" });
        return;
      }
    }
    // Build the assignment draft from the unified rows.
    const draft: DraftAssignment[] = unitRows.map(r => ({
      unitId: r.unitId,
      startDate: form.startDate,
      endDate: null,
      rentShare: r.rentShare,
      chargesShare: r.chargesShare,
    }));
    const unitsValidation = validateLeaseUnits(
      editingLease?.id ?? null,
      form.propertyId,
      draft,
      { monthlyRent: totalRent, monthlyCharges: totalCharges },
      integrityState,
    );
    if (!unitsValidation.allowed) {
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
    void executeLeaseSave();
  };

  const handleLeaseOverrideConfirm = async (reason: string) => {
    if (!editingLease || !pendingOverrideValidation) return;
    try {
      await updateLeasePersisted({ ...editingLease, ...form });
    } catch (error) {
      toast({ title: "Lease could not be saved", description: error instanceof Error ? error.message : String(error), variant: "destructive" });
      return;
    }
    addOverride({
      entityType: "lease",
      entityId: editingLease.id,
      action: `status_change:${form.lifecycleStage}`,
      blockerCodes: pendingOverrideValidation.blockers.map(b => b.code),
      reason,
    });
    setSheetOpen(false);
    toast({ title: "Lease updated (overridden)", description: `Override reason: ${reason}` });
    setPendingOverrideValidation(null);
  };


  // Derive a lease-level receivables status from its receivable items.
  // Used both in the table cell and as a sort key.
  const getLeaseReceivablesSummary = (leaseId: string) => {
    const lease = leases.find(item => item.id === leaseId);
    const today = propertyBusinessDateISO(properties.find(property => property.id === lease?.propertyId), businessNow);
    const items = getReceivableItemsByLease(leaseId).filter(
      ri => ri.status !== "cancelled" && ri.status !== "written-off",
    );
    if (items.length === 0) {
      return { state: "none" as const, outstanding: [], overdue: [], rank: 0 };
    }
    const { outstanding, overdue } = groupReceivableBalances(items, () => today);
    const anyAllocated = items.some(ri => ri.allocatedAmount > 0);
    let state: "paid" | "open" | "partial" | "overdue";
    let rank: number;
    if (outstanding.length === 0) { state = "paid"; rank = 1; }
    else if (overdue.length > 0) { state = "overdue"; rank = 4; }
    else if (anyAllocated) { state = "partial"; rank = 2; }
    else { state = "open"; rank = 3; }
    return { state, outstanding, overdue, rank };
  };

  const dateForLease = (lease: Lease) => propertyBusinessDateISO(
    properties.find(property => property.id === lease.propertyId),
    businessNow,
  );
  const leaseStatus = (lease: Lease) => getLeaseStatus(lease, dateForLease(lease));
  // Sorting and rendering share one dated calculation per lease for this render.
  const monthlyTotals = new Map<string, number | null>();
  const monthlyTotalFor = (lease: Lease) => {
    if (!monthlyTotals.has(lease.id)) {
      monthlyTotals.set(lease.id, displayedMonthlyTotal(lease, dateForLease(lease), integrityState));
    }
    return monthlyTotals.get(lease.id) ?? null;
  };

  const filtered = leases.filter(l => {
    if (view && !inLeaseView(l, dateForLease(l), view)) return false;
    const tenant = tenants.find(t => t.id === l.primaryTenantId);
    const prop = properties.find(p => p.id === l.propertyId);
    const matchSearch = matchesRecord(search, l.leaseReference, tenant && getTenantFullName(tenant), prop?.name, units.find(unit => unit.id === l.unitId)?.unitCode);
    const matchStatus = filterStatus.length === 0 || filterStatus.includes(leaseStatus(l));
    const matchProperty = filterProperty.length === 0 || filterProperty.includes(l.propertyId);
    const matchEnding = !filterEndingSoon || isLeaseEndingWithinDays(l, dateForLease(l), 90);
    const matchNotice = !filterUnderNotice || leaseStatus(l) === "under-notice";
    return matchSearch && matchStatus && matchProperty && matchEnding && matchNotice;
  });

  const sorted = sortRows(filtered, sort, (l, key) => {
    const tenant = tenants.find(t => t.id === l.primaryTenantId);
    const unit = units.find(u => u.id === l.unitId);
    const guarantee = getGuaranteeByLease(l.id);
    switch (key) {
      case "reference": return l.leaseReference;
      case "tenant": return tenant ? getTenantFullName(tenant) : "";
      case "unit": return unit?.unitCode ?? "";
      case "formula": return l.rentFormula;
      case "status": return leaseStatus(l);
      case "guarantee": return guarantee?.status ?? null;
      case "start": return l.startDate;
      case "end": return l.endDate;
      case "total": return monthlyTotalFor(l);
      case "receivables": return getLeaseReceivablesSummary(l.id).rank;
    }
  });

  const { pageItems: pagedLeases, page: leasePage, pageSize: leasePageSize, setPage: setLeasePage, setPageSize: setLeasePageSize, total: leaseTotal, totalPages: leaseTotalPages, from: leaseFrom, to: leaseTo } = usePagination(sorted);

  const formUnits = units.filter(u => u.propertyId === form.propertyId);

  // Intersection of advance-payment tiers across every selected unit. The
  // rent formula can only pick a duration supported by all of them, since one
  // formula applies uniformly to every unit attached to the lease.
  const commonTiers = useMemo(() => {
    const rowsWithUnits = unitRows
      .map(r => units.find(u => u.id === r.unitId))
      .filter((u): u is NonNullable<typeof u> => !!u);
    if (rowsWithUnits.length === 0) return [];
    const perUnit = rowsWithUnits.map(u =>
      new Map(getAllRentTiers(u).map(t => [t.durationMonths, t.monthlyRent])),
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

  // If the current rentFormula is no longer supported by every selected unit
  // (e.g. user added a unit without that tier), reset to monthly.
  if (form.rentFormula !== 1 && unitRows.length > 0 && !commonTiers.some(t => t.durationMonths === form.rentFormula)) {
    // Defer state update out of render.
    Promise.resolve().then(() => {
      setForm(f => ({
        ...f, rentFormula: 1,
        hasAdvancePayment: false, advancePaymentAmount: null, advancePaymentDate: null,
        advanceAllocationMethod: null, advanceAppliedTo: null,
        advanceAllocationStartDate: null, advanceAllocationDurationMonths: null,
        fixedMonthlyReductionAmount: null,
      }));
    });
  }

  // Derived totals for the units table footer + step-3 summary.
  const totalRent = unitRows.reduce((s, r) => s + (r.rentShare ?? 0), 0);
  const totalCharges = unitRows.reduce((s, r) => s + (r.chargesShare ?? 0), 0);

  const addUnitRow = () => {
    setUnitRows(prev => {
      return [...prev, {
        unitId: "",
        rentShare: 0,
        chargesShare: 0,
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
      // When user picks a unit, pre-fill rent + charges from the unit's
      // tier for the currently-selected rent formula (falls back to baseRent).
      if (patch.unitId !== undefined) {
        const u = units.find(uu => uu.id === patch.unitId);
        if (u) {
          const tierRent = getMonthlyRentForMonths(u, form.rentFormula);
          next.rentShare = tierRent ?? u.baseRent ?? 0;
          next.chargesShare = u.baseCharges ?? 0;
        }
      }
      return next;
    }));
  };
  return (
    <div className="page-shell">
      <ListHeader title={t("leases.title")}
        search={search} onSearch={setSearch} placeholder={t("leases.searchPlaceholder")}
        action={t("leases.add")} onAdd={canWrite ? openAdd : undefined} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {view && (
            <Button size="sm" variant="secondary" className="h-auto min-h-9 whitespace-normal bg-accent text-accent-foreground"
              aria-label={t("filter.clear") + ": " + t(leaseViews[view])}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.delete("followUp");
                setParams(next, { replace: true });
              }}>
              {t(leaseViews[view])}<XIcon className="h-4 w-4" />
            </Button>
          )}
          <MultiSelectFilter
            label={t("filter.status")}
            icon={FileCheck}
            values={filterStatus}
            onChange={setFilterStatus}
            options={LEASE_STATUS_FILTERS.map(s => ({
              value: s.value,
              label: t(s.label),
              icon: LEASE_STATUS_ICONS[s.value],
              content: <StatusBadge status={s.value} />,
            }))}
          />
          <MultiSelectFilter
            label={t("filter.property")}
            icon={PROPERTY_ICON}
            values={filterProperty}
            onChange={setFilterProperty}
            options={properties.map(p => ({ value: p.id, label: p.name, icon: PROPERTY_ICON }))}
          />
          <Button aria-pressed={filterEndingSoon} variant={filterEndingSoon ? "default" : "outline"} size="sm" className="font-normal" onClick={() => setFilterEndingSoon(!filterEndingSoon)}>
            <Clock className={cn("h-3.5 w-3.5 mr-1.5", filterEndingSoon ? "text-primary-foreground" : "text-muted-foreground")} />{t("filter.endingSoon")}
          </Button>
          <Button aria-pressed={filterUnderNotice} variant={filterUnderNotice ? "default" : "outline"} size="sm" className="font-normal" onClick={() => setFilterUnderNotice(!filterUnderNotice)}>
            <Bell className={cn("h-3.5 w-3.5 mr-1.5", filterUnderNotice ? "text-primary-foreground" : "text-muted-foreground")} />{t("filter.underNotice")}
          </Button>
        </div>
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {filtered.length} {t(filtered.length === 1 ? "reports.countLease" : "leases.title").toLowerCase()}
        </span>
      </div>

      {leases.length === 0 ? (
        <EmptyState icon={FileText} title={t("leases.empty")} description={t("leases.emptyDesc")} actionLabel={canWrite ? t("leases.add") : undefined} onAction={canWrite ? openAdd : undefined} />
      ) : filtered.length === 0 ? (
        <NoResults onReset={() => {
          setSearch("");
          setFilterStatus([]);
          setFilterProperty([]);
          setFilterEndingSoon(false);
          setFilterUnderNotice(false);
          const next = new URLSearchParams(params);
          next.delete("followUp");
          setParams(next, { replace: true });
        }} />
      ) : (
        <Card>
          <RecordTable summary={["reference", "status", "tenant", "total"]}>
            <TableHeader>
              <TableRow>
                <SortableTableHead sortKey="reference" sort={sort} onSort={toggle}>{t("leases.reference")}</SortableTableHead>
                <SortableTableHead sortKey="tenant" sort={sort} onSort={toggle}>{t("leases.tenant")}</SortableTableHead>
                <SortableTableHead sortKey="unit" sort={sort} onSort={toggle}>{t("leases.unit")}</SortableTableHead>
                <SortableTableHead sortKey="formula" sort={sort} onSort={toggle}>{t("leases.formula")}</SortableTableHead>
                <SortableTableHead sortKey="status" sort={sort} onSort={toggle}>{t("leases.status")}</SortableTableHead>
                <SortableTableHead sortKey="guarantee" sort={sort} onSort={toggle}>{t("leases.guarantee")}</SortableTableHead>
                <SortableTableHead sortKey="start" sort={sort} onSort={toggle}>{t("leases.start")}</SortableTableHead>
                <SortableTableHead sortKey="end" sort={sort} onSort={toggle}>{t("leases.end")}</SortableTableHead>
                <SortableTableHead sortKey="total" sort={sort} onSort={toggle} align="right">{t("leases.total")}</SortableTableHead>
                <SortableTableHead sortKey="receivables" sort={sort} onSort={toggle}>{t("leases.receivables")}</SortableTableHead>
                {canWrite && <TableHead className="text-right">{t("leases.actions")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedLeases.map(l => {
                const monthlyTotal = monthlyTotalFor(l);
                const tenant = tenants.find(t => t.id === l.primaryTenantId);
                const prop = properties.find(p => p.id === l.propertyId);
                const unit = units.find(u => u.id === l.unitId);
                const guarantee = getGuaranteeByLease(l.id);
                const ancillaryUnits = getAncillaryLeaseUnits(l.id, { activeOnly: true });
                const ancillaryCount = ancillaryUnits.length;
                return (
                  <TableRow key={l.id} className="cursor-pointer" onClick={() => navigate(`/leases/${l.id}`)}>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Link to={`/leases/${l.id}`} className="font-medium hover:text-primary" onClick={e => e.stopPropagation()}>{l.leaseReference}</Link>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {tenant ? <Link to={`/tenants/${tenant.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{getTenantFullName(tenant)}</Link> : "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <div className="flex flex-wrap items-center justify-end gap-1.5 md:flex-nowrap md:justify-start">
                        {unit ? <Link to={`/units/${unit.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{unit.unitCode}</Link> : "—"}
                        {mobile ? ancillaryUnits.map(({ unit: u }) => (
                          <Link key={u.id} to={`/units/${u.id}`} className="underline underline-offset-2">{u.unitCode}</Link>
                        )) : ancillaryCount > 0 && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className="cursor-help rounded-sm bg-muted px-1.5 py-0.5 text-xs uppercase text-muted-foreground"
                              >
                                +{ancillaryCount}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                              <div className="space-y-0.5">
                                {ancillaryUnits.map(({ unit: u }) => (
                                  <div key={u.id} className="text-xs">{u.unitCode}</div>
                                ))}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {l.rentFormula === 1
                        ? t("leases.formula.monthly")
                        : `${l.rentFormula} ${t("units.advancePeriodMonths").toLowerCase().replace(/\s*\(.*\)/, "")}`}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={leaseStatus(l)} />
                    </TableCell>
                    <TableCell>
                      {guarantee ? (
                        (() => {
                          if (mobile) return <GuaranteeStatusBadge status={guarantee.status} />;
                          const d = GUARANTEE_DISPLAY[guarantee.status];
                          const Icon = d.icon;
                          const label = t(d.labelKey);
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  aria-label={label}
                                  className={cn(
                                    "inline-flex h-8 w-8 cursor-help items-center justify-center rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                                    d.className,
                                  )}
                                  role="img"
                                  tabIndex={0}
                                >
                                  <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">{label}</TooltipContent>
                            </Tooltip>
                          );
                        })()
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(l.startDate, prop?.locale)}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(l.endDate, prop?.locale)}</TableCell>
                    <TableCell className="text-right font-medium text-foreground">{monthlyTotal === null ? t("advanceCycle.unknown") : prop ? formatCurrency(monthlyTotal, prop.currencyCode, prop.locale) : monthlyTotal}</TableCell>
                    <TableCell>
                      {(() => {
                        const s = getLeaseReceivablesSummary(l.id);
                        if (s.state === "none") {
                          return <span className="text-xs text-muted-foreground">—</span>;
                        }
                        if (mobile) {
                          const amount = s.state === "overdue" ? s.overdue : s.outstanding;
                          return (
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <StatusBadge status={s.state === "partial" ? "partially-paid" : s.state === "open" ? "due" : s.state} />
                              {s.state !== "paid" && <span className="font-medium">{formatMoneyGroups(amount)}</span>}
                            </div>
                          );
                        }
                        if (s.state === "paid") {
                          const label = t("payments.paid");
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  aria-label={label}
                                  className="inline-flex h-8 w-8 cursor-help items-center justify-center rounded-md text-success hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                  role="img"
                                  tabIndex={0}
                                >
                                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">{label}</TooltipContent>
                            </Tooltip>
                          );
                        }
                        if (s.state === "overdue") {
                          const label = t("payments.overdue");
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  aria-label={label}
                                  className="inline-flex h-8 w-8 cursor-help items-center justify-center rounded-md text-destructive hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                  role="img"
                                  tabIndex={0}
                                >
                                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                {label} · {formatMoneyGroups(s.overdue)}
                              </TooltipContent>
                            </Tooltip>
                          );
                        }
                        if (s.state === "partial") {
                          const label = t("payments.partiallyPaid");
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  aria-label={label}
                                  className="inline-flex h-8 w-8 cursor-help items-center justify-center rounded-md text-warning hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                  role="img"
                                  tabIndex={0}
                                >
                                  <Clock className="h-4 w-4" aria-hidden="true" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                {label} · {formatMoneyGroups(s.outstanding)}
                              </TooltipContent>
                            </Tooltip>
                          );
                        }
                        const label = t("payments.due");
                        return (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                aria-label={label}
                                className="inline-flex h-8 w-8 cursor-help items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                role="img"
                                tabIndex={0}
                              >
                                <Clock className="h-4 w-4" aria-hidden="true" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                              {label} · {formatMoneyGroups(s.outstanding)}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })()}
                    </TableCell>
                    {canWrite && <TableCell className="text-right">
                      {l.lifecycleStage === "draft" && (
                        <Button variant="ghost" size="icon" aria-label={t("leases.edit")} title={t("leases.edit")} onClick={(e) => { e.stopPropagation(); openEdit(l); }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </RecordTable>
          <TablePagination page={leasePage} pageSize={leasePageSize} total={leaseTotal} totalPages={leaseTotalPages} from={leaseFrom} to={leaseTo} onPageChange={setLeasePage} onPageSizeChange={setLeasePageSize} />
        </Card>
      )}

      {editingLease && (
        <LeaseEditDialog
          lease={editingLease}
          open={canWrite && sheetOpen}
          onOpenChange={(open) => {
            setSheetOpen(open);
            if (!open) setEditingLease(null);
          }}
        />
      )}

      {!editingLease && (
      <LeaseAddDialog open={canWrite && sheetOpen} onOpenChange={setSheetOpen} onCreated={(lease) => navigate(`/leases/${lease.id}`)} />
      )}

      {/* Override Confirm Dialog */}
      {pendingOverrideValidation && (
        <OverrideConfirmDialog
          open={canWrite && overrideDialogOpen}
          onOpenChange={(v) => { setOverrideDialogOpen(v); if (!v) setPendingOverrideValidation(null); }}
          validation={pendingOverrideValidation}
          actionLabel="Override and Save"
          onOverride={handleLeaseOverrideConfirm}
        />
      )}
    </div>
  );
}
