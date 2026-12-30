import { FormField } from "@/components/shared/FormField";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { useBusinessNow } from "@/hooks/use-business-now";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ArrowLeft, Mail, Phone, Calendar, CreditCard, MapPin, Clock, MoreVertical, Trash2, ChevronDown, Pencil, Plus, Building2, User, Briefcase, Hash, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { getTenantFullName, getLeaseStatus, type Tenant } from "@/types";
import { getItemTypeLabel, getSourceTypeLabel, isReceivableOutstanding, isReceiptAllocatable, type ReceivableItem } from "@/types/receivables";
import { formatDate, formatCurrency, formatPeriodMonth } from "@/lib/formatters";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { useTableSort, useSortedRows } from "@/hooks/use-table-sort";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DeleteDialog } from "@/components/shared/DeleteDialog";
import { TenantDialog } from "@/components/tenants/TenantDialog";
import { CashReceiptDialog } from "@/components/payments/CashReceiptDialog";
import { useToast } from "@/hooks/use-toast";
import { formatMoneyGroups, sumMoneyByCurrency } from "@/lib/money";
import { detailLinkClass } from "@/lib/detailLinks";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";
import { VersionConflictError } from "@/lib/repo";

export default function TenantDetail() {
  const { id } = useParams<{ id: string }>();
  const { tenants } = useAppData();
  const { t } = useSettings();
  const tenant = tenants.find(tn => tn.id === id);
  if (!tenant) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">{t("detail.tenantNotFound")}</p>
        <Button variant="link" asChild className="mt-2"><Link to="/tenants">← {t("nav.tenants")}</Link></Button>
      </div>
    );
  }
  return <TenantDetailContent key={tenant.id} tenant={tenant} />;
}

function TenantDetailContent({ tenant }: { tenant: Tenant }) {
  const { leases, units, properties, deleteTenantPersisted, updateTenantPersisted, refreshTenant, getCashReceiptsByTenant, getReceivableItemsByTenant } = useAppData();
  const { t } = useSettings();
  const businessNow = useBusinessNow();
  const canWrite = usePortfolioWriteAccess();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [contactOpen, setContactOpen] = useState(true);
  const [receivablesOpen, setReceivablesOpen] = useState(true);
  const [receiptsOpen, setReceiptsOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [notesOpen, setNotesOpen] = useState(true);
  const [editTenantOpen, setEditTenantOpen] = useState(false);
  const [recordReceiptOpen, setRecordReceiptOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState<{ notes: string; updatedAt: string; savedNotes?: string } | null>(null);
  const [notesError, setNotesError] = useState<"tenantDetail.notesConflict" | "tenantDetail.notesLoadFailed" | "tenantDetail.notesSaveFailed" | null>(null);
  const needsReload = notesError === "tenantDetail.notesConflict" || notesError === "tenantDetail.notesLoadFailed";
  const [savingNotes, setSavingNotes] = useState(false);

  const tenantLeases = leases.filter(l => l.primaryTenantId === tenant.id || l.coTenantIds.includes(tenant.id));
  const activeLease = tenantLeases.find(l => l.lifecycleStage === "active");
  const activeProperty = activeLease ? properties.find(p => p.id === activeLease.propertyId) : null;
  const tenantReceipts = getCashReceiptsByTenant(tenant.id);
  const unappliedCreditGroups = sumMoneyByCurrency(tenantReceipts
    .filter(isReceiptAllocatable)
    .map(receipt => ({ amount: receipt.unmatchedAmount, currencyCode: receipt.currencyCode, locale: activeProperty?.locale })));
  const recentReceipts = [...tenantReceipts].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)).slice(0, 10);
  const tenantReceivables = getReceivableItemsByTenant(tenant.id);
  const dateForReceivable = (item: ReceivableItem) => propertyBusinessDateISO(
    properties.find(property => property.id === item.propertyId),
    businessNow,
  );

  const recvLocale = activeProperty?.locale;

  const enrichedReceivables = tenantReceivables.map(ri => {
    let effectiveStatus = ri.status;
    if (ri.outstandingAmount > 0 && ri.dueDate < dateForReceivable(ri) && (ri.status === "open" || ri.status === "partially-paid")) effectiveStatus = "overdue";
    const lease = ri.leaseId ? leases.find(l => l.id === ri.leaseId) : undefined;
    const unit = ri.unitId ? units.find(u => u.id === ri.unitId) : undefined;
    return { ...ri, effectiveStatus, leaseRef: lease?.leaseReference ?? "", unitCode: unit?.unitCode ?? "", lease, unit };
  });

  const rentCollectedGroups = sumMoneyByCurrency(tenantReceivables
    .filter(ri => ri.itemType === "rent")
    .map(ri => ({ amount: ri.allocatedAmount, currencyCode: ri.currencyCode, locale: recvLocale })));
  const chargesCollectedGroups = sumMoneyByCurrency(tenantReceivables
    .filter(ri => ri.itemType === "charges" || ri.itemType === "charges-adjustment")
    .map(ri => ({ amount: ri.allocatedAmount, currencyCode: ri.currencyCode, locale: recvLocale })));
  const outstandingGroups = sumMoneyByCurrency(tenantReceivables
    .filter(isReceivableOutstanding)
    .map(ri => ({ amount: ri.outstandingAmount, currencyCode: ri.currencyCode, locale: recvLocale })));
  const overdueGroups = sumMoneyByCurrency(tenantReceivables
    .filter(ri => isReceivableOutstanding(ri) && ri.dueDate < dateForReceivable(ri))
    .map(ri => ({ amount: ri.outstandingAmount, currencyCode: ri.currencyCode, locale: recvLocale })));
  const totalExpectedGroups = sumMoneyByCurrency(tenantReceivables.map(ri => ({ amount: ri.expectedAmount, currencyCode: ri.currencyCode, locale: recvLocale })));
  const totalAllocatedGroups = sumMoneyByCurrency(tenantReceivables.map(ri => ({ amount: ri.allocatedAmount, currencyCode: ri.currencyCode, locale: recvLocale })));
  const totalOutstandingGroups = outstandingGroups;
  const overdueTotal = overdueGroups.reduce((s, g) => s + g.amount, 0);

  type RecvSortKey = "period" | "type" | "dueDate" | "lease" | "unit" | "expected" | "allocated" | "outstanding" | "status";
  const { sort: recvSort, toggle: toggleRecvSort } = useTableSort<RecvSortKey>("dueDate", "desc");
  const sortedReceivables = useSortedRows(enrichedReceivables, recvSort, (ri, key) => {
    switch (key) {
      case "period": return ri.periodMonth ?? "";
      case "type": return getItemTypeLabel(t, ri.itemType);
      case "dueDate": return ri.dueDate;
      case "lease": return ri.leaseRef;
      case "unit": return ri.unitCode;
      case "expected": return ri.expectedAmount;
      case "allocated": return ri.allocatedAmount;
      case "outstanding": return ri.outstandingAmount;
      case "status": return ri.effectiveStatus;
    }
  });

  const handleDeleteTenant = async (tid: string) => {
    if (!canWrite) return;
    try {
      await deleteTenantPersisted(tid);
      toast({ title: t("tenantDetail.toastDeleted") });
      navigate("/tenants");
    } catch (err) {
      toast({ title: t("common.validationError"), description: err instanceof Error ? err.message : "Tenant could not be deleted.", variant: "destructive" });
      throw err;
    }
  };

  const saveNotes = async () => {
    if (!canWrite || !notesDraft || savingNotes || needsReload) return;
    setSavingNotes(true);
    try {
      await updateTenantPersisted({ id: tenant.id, notes: notesDraft.notes, updatedAt: notesDraft.updatedAt });
      setNotesDraft(null);
    } catch (err) {
      setNotesError(err instanceof VersionConflictError ? "tenantDetail.notesConflict" : "tenantDetail.notesSaveFailed");
    } finally {
      setSavingNotes(false);
    }
  };

  const reloadNotes = async () => {
    if (!canWrite || !notesDraft || savingNotes) return;
    setSavingNotes(true);
    try {
      const latest = await refreshTenant(tenant.id);
      setNotesDraft({ ...notesDraft, updatedAt: latest.updatedAt, savedNotes: latest.notes ?? "" });
      setNotesError(null);
    } catch {
      setNotesError("tenantDetail.notesLoadFailed");
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div className="page-shell record-detail">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="page-title [overflow-wrap:anywhere]">{getTenantFullName(tenant)}</h1>
            <Badge variant="outline" className="gap-1 font-normal">
              {tenant.kind === "corporation"
                ? <><Building2 className="h-3 w-3" />{t("tenants.kind.corporation")}</>
                : <><User className="h-3 w-3" />{t("tenants.kind.individual")}</>}
            </Badge>
            <StatusBadge status={tenant.status} />
          </div>
          {canWrite && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={t("tenantDetail.moreActions")}>
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DeleteDialog
                entityType="tenant"
                entityId={tenant.id}
                entityLabel={getTenantFullName(tenant)}
                onDelete={handleDeleteTenant}
                trigger={
                  <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive focus:text-destructive">
                    <Trash2 className="h-4 w-4 mr-2" />{t("action.delete")}
                  </DropdownMenuItem>
                }
              />
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      </div>

      {/* Contact Info */}
      <Collapsible open={contactOpen} onOpenChange={setContactOpen}>
      <Card>
        <SectionHeader title={<>{t("detail.contactInfo")}</>}>
            <div className="flex items-center gap-2">
              {canWrite && <Button variant="outline" size="sm" className="gap-1" onClick={(e) => { e.stopPropagation(); setEditTenantOpen(true); }}>
                <Pencil className="h-3.5 w-3.5" />{t("action.edit")}
              </Button>}
              <span className="inline-flex items-center justify-center h-7 w-7">
                <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", contactOpen && "rotate-180")} />
              </span>
            </div>
          </SectionHeader>
        <CollapsibleContent>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {tenant.kind === "corporation" && (
              <>
                <div className="flex items-start gap-2"><Building2 className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.companyName")}</p><p className="text-sm font-medium text-foreground">{tenant.companyName || "—"}</p></div></div>
                {tenant.legalForm && (
                  <div className="flex items-start gap-2"><Briefcase className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.legalForm")}</p><p className="text-sm font-medium text-foreground">{tenant.legalForm}</p></div></div>
                )}
                {tenant.registrationNumber && (
                  <div className="flex items-start gap-2"><Hash className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.registrationNumber")}</p><p className="text-sm font-medium text-foreground">{tenant.registrationNumber}</p></div></div>
                )}
                {tenant.vatNumber && (
                  <div className="flex items-start gap-2"><Receipt className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.vatNumber")}</p><p className="text-sm font-medium text-foreground">{tenant.vatNumber}</p></div></div>
                )}
                {(tenant.contactFirstName || tenant.contactLastName) && (
                  <div className="flex items-start gap-2"><User className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.mainContact")}</p><p className="text-sm font-medium text-foreground">{`${tenant.contactFirstName ?? ""} ${tenant.contactLastName ?? ""}`.trim()}{tenant.contactRole ? ` — ${tenant.contactRole}` : ""}</p></div></div>
                )}
              </>
            )}
            <div className="flex items-start gap-2"><Mail className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.email")}</p><p className="text-sm font-medium text-foreground">{tenant.email}</p></div></div>
            <div className="flex items-start gap-2"><Phone className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.phone")}</p><p className="text-sm font-medium text-foreground">{tenant.phone || "—"}</p></div></div>
            {tenant.kind === "individual" && (
              <div className="flex items-start gap-2"><Calendar className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("tenants.dateOfBirth")}</p><p className="text-sm font-medium text-foreground">{tenant.dateOfBirth ? formatDate(tenant.dateOfBirth) : "—"}</p></div></div>
            )}
            {tenant.kind === "individual" && tenant.identificationNumber && (
              <div className="flex items-start gap-2"><CreditCard className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{t("detail.idNumber")}</p><p className="text-sm font-medium text-foreground">{tenant.identificationNumber}</p></div></div>
            )}
            {tenant.currentAddress && (
              <div className="flex items-start gap-2 col-span-2"><MapPin className="h-4 w-4 text-muted-foreground mt-0.5" /><div><p className="text-xs text-muted-foreground">{tenant.kind === "corporation" ? t("tenants.registeredAddress") : t("tenants.currentAddress")}</p><p className="text-sm font-medium text-foreground">{tenant.currentAddress}</p></div></div>
            )}
          </div>
        </CardContent>
        </CollapsibleContent>
      </Card>
      </Collapsible>

      {/* Lease History */}
      <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
      <Card>
        <SectionHeader title={<>{t("detail.leaseHistory")}</>}>
            <span className="inline-flex items-center justify-center h-7 w-7">
              <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", historyOpen && "rotate-180")} />
            </span>
          </SectionHeader>
        <CollapsibleContent>
        <CardContent>
          {tenantLeases.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("detail.noLeases")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.property")}</TableHead>
                  <TableHead className="text-xs">{t("table.unit")}</TableHead>
                  <TableHead className="text-xs">{t("tenantDetail.period")}</TableHead>
                  <TableHead className="text-xs">{t("table.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tenantLeases.map(l => {
                  const prop = properties.find(p => p.id === l.propertyId);
                  const unit = units.find(u => u.id === l.unitId);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="font-mono text-xs"><Link to={`/leases/${l.id}`} className={detailLinkClass}>{l.leaseReference}</Link></TableCell>
                      <TableCell className="text-muted-foreground text-sm">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">{unit?.unitCode ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">{formatDate(l.startDate, prop?.locale)} — {formatDate(l.endDate, prop?.locale)}</TableCell>
                      <TableCell><StatusBadge status={getLeaseStatus(l, propertyBusinessDateISO(
                        properties.find(property => property.id === l.propertyId), businessNow,
                      ))} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
        </CollapsibleContent>
      </Card>
      </Collapsible>

      {/* Receivables (KPI strip + sortable scrollable table with sticky totals) */}
      <Collapsible open={receivablesOpen} onOpenChange={setReceivablesOpen}>
        <Card>
          <SectionHeader title={<>{t("leaseDetail.receivables")}</>}>
              <span className="inline-flex items-center justify-center h-7 w-7">
                <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", receivablesOpen && "rotate-180")} />
              </span>
            </SectionHeader>
          <CollapsibleContent>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 border-b pb-4 mb-4">
                <div>
                  <p className="text-xs text-muted-foreground">{t("leaseDetail.rentCollected")}</p>
                  <p className="text-lg font-bold text-success">{formatMoneyGroups(rentCollectedGroups)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("leaseDetail.chargesCollected")}</p>
                  <p className="text-lg font-bold text-success">{formatMoneyGroups(chargesCollectedGroups)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("table.outstanding")}</p>
                  <p className="text-lg font-bold text-foreground">{formatMoneyGroups(outstandingGroups)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("table.overdue")}</p>
                  <p className={`text-lg font-bold ${overdueTotal > 0 ? "text-destructive" : "text-foreground"}`}>
                    
                    {formatMoneyGroups(overdueGroups)}
                  </p>
                </div>
                {unappliedCreditGroups.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground">{t("leaseDetail.unappliedCredit")}</p>
                    <p className="min-w-0 break-words text-lg font-bold text-primary">{formatMoneyGroups(unappliedCreditGroups)}</p>
                  </div>
                )}
              </div>
              {enrichedReceivables.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("leaseDetail.noReceivables")}</p>
              ) : (
                <div className="max-h-[480px] overflow-y-auto rounded-md border">
                  <Table>
                    <TableHeader className="sticky top-0 bg-background z-10">
                      <TableRow>
                        <SortableTableHead sortKey="period" sort={recvSort} onSort={toggleRecvSort} className="text-xs">{t("leaseDetail.period")}</SortableTableHead>
                        <SortableTableHead sortKey="type" sort={recvSort} onSort={toggleRecvSort} className="text-xs">{t("table.type")}</SortableTableHead>
                        <SortableTableHead sortKey="dueDate" sort={recvSort} onSort={toggleRecvSort} className="text-xs">{t("payments.table.dueDate")}</SortableTableHead>
                        <SortableTableHead sortKey="lease" sort={recvSort} onSort={toggleRecvSort} className="text-xs">{t("tenantDetail.lease")}</SortableTableHead>
                        <SortableTableHead sortKey="unit" sort={recvSort} onSort={toggleRecvSort} className="text-xs">{t("table.unit")}</SortableTableHead>
                        <SortableTableHead sortKey="expected" sort={recvSort} onSort={toggleRecvSort} align="right" className="text-xs">{t("payments.table.expected")}</SortableTableHead>
                        <SortableTableHead sortKey="allocated" sort={recvSort} onSort={toggleRecvSort} align="right" className="text-xs">{t("payments.table.allocated")}</SortableTableHead>
                        <SortableTableHead sortKey="outstanding" sort={recvSort} onSort={toggleRecvSort} align="right" className="text-xs">{t("payments.table.outstanding")}</SortableTableHead>
                        <SortableTableHead sortKey="status" sort={recvSort} onSort={toggleRecvSort} className="text-xs">{t("payments.table.status")}</SortableTableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedReceivables.map(ri => (
                        <TableRow key={ri.id}>
                          <TableCell className="text-xs text-muted-foreground">
                            {ri.cycleEndDate && (ri.itemType === "rent" || ri.itemType === "charges") && ri.periodMonth && ri.cycleEndDate.slice(0, 7) !== ri.periodMonth
                              ? `${formatPeriodMonth(ri.periodMonth)} → ${formatPeriodMonth(ri.cycleEndDate.slice(0, 7))}`
                              : formatPeriodMonth(ri.periodMonth)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{getItemTypeLabel(t, ri.itemType)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDate(ri.dueDate, recvLocale)}</TableCell>
                          <TableCell className="font-mono text-xs">{ri.lease ? <Link to={`/leases/${ri.lease.id}`} className={detailLinkClass}>{ri.lease.leaseReference}</Link> : "—"}</TableCell>
                          <TableCell className="font-mono text-xs">{ri.unit ? <Link to={`/units/${ri.unit.id}`} className={detailLinkClass}>{ri.unit.unitCode}</Link> : "—"}</TableCell>
                          <TableCell className="text-right text-sm font-medium">{formatCurrency(ri.expectedAmount, ri.currencyCode, recvLocale)}</TableCell>
                          <TableCell className="text-right text-sm text-muted-foreground">{formatCurrency(ri.allocatedAmount, ri.currencyCode, recvLocale)}</TableCell>
                          <TableCell className="text-right text-sm font-medium">{ri.outstandingAmount > 0 ? formatCurrency(ri.outstandingAmount, ri.currencyCode, recvLocale) : "—"}</TableCell>
                          <TableCell><StatusBadge status={ri.effectiveStatus} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter className="sticky bottom-0">
                      <TableRow>
                        <TableCell className="text-xs font-medium" colSpan={5}>{t("leaseDetail.total")}</TableCell>
                        <TableCell className="text-right text-sm font-semibold">{formatMoneyGroups(totalExpectedGroups)}</TableCell>
                        <TableCell className="text-right text-sm font-semibold">{formatMoneyGroups(totalAllocatedGroups)}</TableCell>
                        <TableCell className="text-right text-sm font-semibold">{formatMoneyGroups(totalOutstandingGroups)}</TableCell>
                        <TableCell />
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Recent Cash Receipts */}
      <Collapsible open={receiptsOpen} onOpenChange={setReceiptsOpen}>
        <Card>
          <SectionHeader title={<>{t("tenantDetail.recentCashReceipts")}</>}>
              <div className="flex items-center gap-2">
                {canWrite && <Button variant="outline" size="sm" className="gap-1" onClick={(e) => { e.stopPropagation(); setRecordReceiptOpen(true); }}>
                  <Plus className="h-4 w-4" />{t("payments.recordCashReceipt")}
                </Button>}
                <span className="inline-flex items-center justify-center h-7 w-7">
                  <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", receiptsOpen && "rotate-180")} />
                </span>
              </div>
            </SectionHeader>
          <CollapsibleContent>
          <CardContent>
            {recentReceipts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("leaseDetail.noCashReceipts")}</p>
            ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("common.date")}</TableHead>
                  <TableHead className="text-xs">{t("tenantDetail.lease")}</TableHead>
                  <TableHead className="text-xs text-right">{t("table.received")}</TableHead>
                  <TableHead className="text-xs text-right">{t("tenantDetail.unmatched")}</TableHead>
                  <TableHead className="text-xs">{t("tenantDetail.source")}</TableHead>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentReceipts.map(cr => {
                  const lease = cr.leaseId ? leases.find(l => l.id === cr.leaseId) : undefined;
                  const prop = lease ? properties.find(pr => pr.id === lease.propertyId) : undefined;
                  return (
                    <TableRow key={cr.id}>
                      <TableCell className="text-xs text-muted-foreground">{formatDate(cr.paymentDate, prop?.locale)}</TableCell>
                      <TableCell className="font-mono text-xs">{lease ? <Link to={`/leases/${lease.id}`} className={detailLinkClass}>{lease.leaseReference}</Link> : "—"}</TableCell>
                      <TableCell className="text-right text-sm font-medium">{formatCurrency(cr.amountReceived, cr.currencyCode, prop?.locale)}</TableCell>
                      <TableCell className="text-right text-sm">{cr.unmatchedAmount > 0 ? formatCurrency(cr.unmatchedAmount, cr.currencyCode, prop?.locale) : "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{getSourceTypeLabel(t, cr.sourceType)}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{cr.reference || "—"}</TableCell>
                      <TableCell><StatusBadge status={cr.status} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            )}
          </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Notes */}
      <Collapsible open={notesOpen} onOpenChange={setNotesOpen}>
      <Card>
        <SectionHeader title={<>{t("common.notes")}</>}>
            <div className="flex items-center gap-2">
              {canWrite && <Button variant="outline" size="sm" className="gap-1" onClick={(e) => {
                e.stopPropagation();
                setNotesError(null);
                setNotesDraft({ notes: tenant.notes ?? "", updatedAt: tenant.updatedAt });
              }}>
                <Pencil className="h-3.5 w-3.5" />{t("action.edit")}
              </Button>}
              <span className="inline-flex items-center justify-center h-7 w-7">
                <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", notesOpen && "rotate-180")} />
              </span>
            </div>
          </SectionHeader>
        <CollapsibleContent>
          <CardContent>
            {tenant.notes
              ? <p className="text-sm text-muted-foreground whitespace-pre-wrap">{tenant.notes}</p>
              : <p className="text-sm text-muted-foreground italic">—</p>}
          </CardContent>
        </CollapsibleContent>
      </Card>
      </Collapsible>

      <TenantDialog open={canWrite && editTenantOpen} onOpenChange={setEditTenantOpen} editingTenant={tenant} />
      <CashReceiptDialog
        open={canWrite && recordReceiptOpen}
        onOpenChange={setRecordReceiptOpen}
        prefillTenantId={tenant.id}
        prefillLeaseId={activeLease?.id}
        lockTenant
      />

      <Dialog open={canWrite && !!notesDraft} onOpenChange={open => { if (!open && !savingNotes) setNotesDraft(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("common.notes")}</DialogTitle>
          </DialogHeader>
          {!needsReload && notesDraft?.savedNotes !== undefined && (
            <div role="status" className="space-y-1 text-sm">
              <p className="font-medium">{t("tenantDetail.savedNotes")}</p>
              <p className="max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3">{notesDraft.savedNotes || t("tenantDetail.emptyNotes")}</p>
            </div>
          )}
          <FormField htmlFor="tenant-notes" label={t(notesDraft?.savedNotes !== undefined ? "tenantDetail.yourDraft" : "common.notes")} error={notesError && t(notesError)}>
            <Textarea id="tenant-notes" rows={6} disabled={savingNotes} value={notesDraft?.notes ?? ""} onChange={(e) => notesDraft && setNotesDraft({ ...notesDraft, notes: e.target.value })} />
          </FormField>
          <DialogFooter>
            <Button disabled={savingNotes} variant="outline" onClick={() => setNotesDraft(null)}>{t("action.cancel")}</Button>
            {needsReload ? (
              <Button disabled={savingNotes} onClick={reloadNotes}>{t("tenantDetail.reloadNotes")}</Button>
            ) : (
              <Button disabled={savingNotes} onClick={saveNotes}>{t(notesDraft?.savedNotes !== undefined ? "tenantDetail.saveDraftNotes" : "action.save")}</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{t("tenantDetail.created")}: {formatDate(tenant.createdAt, activeProperty?.locale)}</span>
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{t("tenantDetail.updated")}: {formatDate(tenant.updatedAt, activeProperty?.locale)}</span>
      </div>
    </div>
  );
}
