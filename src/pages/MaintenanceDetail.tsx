import { FormField } from "@/components/shared/FormField";
import { useEffect, useRef, useState } from "react";
import { localTodayISO } from "@/lib/calendarToday";
import { useParams, Link } from "react-router-dom";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PriorityLabel } from "@/components/shared/PriorityLabel";
import { ArrowLeft, Wrench, Building2, DoorOpen, User, Clock, CalendarClock, HardHat, StickyNote, Pencil } from "lucide-react";
import { formatDate } from "@/lib/formatters";
import { getTenantFullName } from "@/types";
import { MAINTENANCE_CATEGORY_KEYS, MAINTENANCE_PRIORITY_KEYS, MAINTENANCE_STATUS_KEYS, MaintenanceTicket, MaintenanceStatus, MaintenanceCategory, MaintenancePriority } from "@/types/maintenance";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import { DateInput } from "@/components/shared/DateInput";
import { useToast } from "@/hooks/use-toast";
import { detailLinkClass } from "@/lib/detailLinks";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";
import { mirror, TABLES } from "@/lib/repo";

type VersionedTicket = MaintenanceTicket & { updatedAt?: string };

export default function MaintenanceDetail() {
  const { id } = useParams<{ id: string }>();
  const { tickets, properties, units, tenants, vendors, retryLoad } = useAppData();
  const { toast } = useToast();
  const { t } = useSettings();
  const writable = usePortfolioWriteAccess();
  const [editing, setEditing] = useState<VersionedTicket | null>(null);
  const [saving, setSaving] = useState(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const ticket: VersionedTicket | undefined = tickets.find(x => x.id === id);
  const canWrite = writable && !!ticket?.updatedAt;
  useEffect(() => {
    // A newly inserted ticket may not have its server-issued version yet.
    if (writable && ticket && !ticket.updatedAt) retryLoad();
  }, [writable, ticket, retryLoad]);

  const save = async (original: VersionedTicket, changes: Partial<MaintenanceTicket>, title: string) => {
    if (!canWrite || saving || !original.updatedAt) return;
    setSaving(true);
    try {
      await mirror.updateReturningAsync(TABLES.tickets, original.id, changes, original.updatedAt);
      if (!active.current) return;
      setEditing(null);
      toast({ title });
      retryLoad();
    } catch (err) {
      toast({ title: t("common.validationError"), description: err instanceof Error ? err.message : "Maintenance ticket could not be saved.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };
  if (!ticket) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">{t("detail.ticketNotFound")}</p>
        <Button variant="link" asChild className="mt-2"><Link to="/maintenance">← {t("nav.maintenance")}</Link></Button>
      </div>
    );
  }

  const property = properties.find(p => p.id === ticket.propertyId);
  const unit = units.find(u => u.id === ticket.unitId);
  const tenant = ticket.tenantId ? tenants.find(tn => tn.id === ticket.tenantId) : null;
  const vendor = ticket.assignedVendorId ? vendors.find(v => v.id === ticket.assignedVendorId) : null;

  const quickStatusChange = (status: MaintenanceStatus) => save(
    ticket, status === "completed" ? { status, completedDate: localTodayISO() } : { status },
    t("maintenance.statusChangedTo").replace("{status}", t(MAINTENANCE_STATUS_KEYS[status])),
  );

  return (
    <div className="page-shell record-detail">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <h1 className="page-title [overflow-wrap:anywhere]">{ticket.title}</h1>
              <StatusBadge status={ticket.status} />
              <PriorityLabel priority={ticket.priority} />
            </div>
            <p className="text-sm text-muted-foreground mt-1">{t(MAINTENANCE_CATEGORY_KEYS[ticket.category])} · {formatDate(ticket.createdDate, property?.locale)}</p>
          </div>
          {canWrite && <Button variant="outline" size="sm" disabled={saving} onClick={() => setEditing(ticket)}>
            <Pencil className="h-3.5 w-3.5 mr-1.5" />{t("action.edit")}
          </Button>}
        </div>
      </div>

      {/* Quick Actions */}
      {canWrite && <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm font-medium">{t("detail.quickActions")}</CardTitle></CardHeader>
        <CardContent>
          <fieldset disabled={saving} className="flex gap-2 flex-wrap">
            {ticket.status === "open" && (
              <Button size="sm" variant="outline" onClick={() => quickStatusChange("assigned")}>{t("detail.markAssigned")}</Button>
            )}
            {ticket.status !== "in-progress" && ticket.status !== "completed" && ticket.status !== "cancelled" && (
              <Button size="sm" variant="outline" onClick={() => quickStatusChange("in-progress")}>{t("detail.markInProgress")}</Button>
            )}
            {ticket.status !== "completed" && (
              <Button size="sm" onClick={() => quickStatusChange("completed")}>{t("detail.markCompleted")}</Button>
            )}
            {ticket.status !== "cancelled" && ticket.status !== "completed" && (
              <Button size="sm" variant="destructive" onClick={() => quickStatusChange("cancelled")}>{t("action.cancel")}</Button>
            )}
          </fieldset>
        </CardContent>
      </Card>}

      {/* Context */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm font-medium">{t("detail.contextSection")}</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="flex items-start gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground">{t("table.property")}</p>
                {property ? <Link to={`/properties/${property.id}`} className={`text-sm font-medium ${detailLinkClass}`}>{property.name}</Link> : <p className="text-sm text-foreground">—</p>}
              </div>
            </div>
            <div className="flex items-start gap-2">
              <DoorOpen className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground">{t("table.unit")}</p>
                {unit ? <Link to={`/units/${unit.id}`} className={`text-sm font-medium ${detailLinkClass}`}>{unit.unitCode}</Link> : <p className="text-sm text-foreground">—</p>}
              </div>
            </div>
            <div className="flex items-start gap-2">
              <User className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground">{t("table.tenant")}</p>
                {tenant ? <Link to={`/tenants/${tenant.id}`} className={`text-sm font-medium ${detailLinkClass}`}>{getTenantFullName(tenant)}</Link> : <p className="text-sm text-muted-foreground">—</p>}
              </div>
            </div>
            <div className="flex items-start gap-2">
              <HardHat className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground">{t("maintenance.vendor")}</p>
                {vendor ? <Link to={`/vendors/${vendor.id}`} className={`text-sm font-medium ${detailLinkClass}`}>{vendor.vendorName}</Link> : <p className="text-sm text-muted-foreground">{t("maintenance.unassigned")}</p>}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Details */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm font-medium">{t("detail.ticketDetails")}</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("maintenance.category")}</p>
              <p className="text-sm font-medium text-foreground">{t(MAINTENANCE_CATEGORY_KEYS[ticket.category])}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("maintenance.priority")}</p>
              <PriorityLabel priority={ticket.priority} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("maintenance.status")}</p>
              <StatusBadge status={ticket.status} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("maintenance.created")}</p>
              <p className="text-sm font-medium text-foreground">{formatDate(ticket.createdDate, property?.locale)}</p>
            </div>
            {ticket.scheduledDate && (
              <div>
                <p className="text-xs text-muted-foreground">{t("maintenance.scheduled")}</p>
                <p className="text-sm font-medium text-foreground">{formatDate(ticket.scheduledDate, property?.locale)}</p>
              </div>
            )}
            {ticket.completedDate && (
              <div>
                <p className="text-xs text-muted-foreground">{t("status.completed")}</p>
                <p className="text-sm font-medium text-success">{formatDate(ticket.completedDate, property?.locale)}</p>
              </div>
            )}
          </div>
          {ticket.description && (
            <div className="mt-4">
              <p className="text-xs text-muted-foreground mb-1">{t("common.description")}</p>
              <p className="text-sm text-foreground">{ticket.description}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notes */}
      {(ticket.internalNotes || ticket.residentVisibleNotes) && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm font-medium flex items-center gap-1.5"><StickyNote className="h-4 w-4" />{t("common.notes")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {ticket.internalNotes && (
              <div>
                <p className="text-xs text-muted-foreground mb-1">{t("maintenance.internalNotes")}</p>
                <p className="text-sm text-foreground">{ticket.internalNotes}</p>
              </div>
            )}
            {ticket.residentVisibleNotes && (
              <div>
                <p className="text-xs text-muted-foreground mb-1">{t("maintenance.residentNotes")}</p>
                <p className="text-sm text-foreground">{ticket.residentVisibleNotes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Timestamps */}
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{t("maintenance.created")}: {formatDate(ticket.createdDate, property?.locale)}</span>
        {ticket.scheduledDate && <span className="flex items-center gap-1"><CalendarClock className="h-3 w-3" />{t("maintenance.scheduled")}: {formatDate(ticket.scheduledDate, property?.locale)}</span>}
      </div>

      {/* Edit Sheet */}
      {canWrite && editing?.id === ticket.id && <EditTicketSheet
        ticket={editing}
        saving={saving}
        onSave={changes => save(editing, changes, t("maintenance.toastUpdated"))}
        onClose={() => { if (!saving) setEditing(null); }}
      />}
    </div>
  );
}

function EditTicketSheet({ ticket, saving, onSave, onClose }: {
  ticket: MaintenanceTicket;
  saving: boolean;
  onSave: (changes: Partial<MaintenanceTicket>) => void;
  onClose: () => void;
}) {
  const { properties, units, vendors } = useAppData();
  const { t } = useSettings();
  const [form, setForm] = useState(ticket);

  const formUnits = units.filter(u => u.propertyId === form.propertyId);

  const handleSave = () => {
    const changes = Object.fromEntries(Object.entries(form)
      .filter(([key, value]) => ticket[key as keyof MaintenanceTicket] !== value));
    if (Object.keys(changes).length) onSave(changes);
    else onClose();
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("maintenance.edit")}</DialogTitle></DialogHeader>
        <fieldset disabled={saving} className="space-y-4 mt-6">
          <FormField label={t("maintenance.titleField")}><Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></FormField>
          <FormField label={t("common.description")}><Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={3} /></FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("maintenance.property")}>
              <Select value={form.propertyId} onValueChange={v => setForm(f => ({ ...f, propertyId: v, unitId: "" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{properties.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
            <FormField label={t("maintenance.unit")}>
              <Select value={form.unitId} onValueChange={v => setForm(f => ({ ...f, unitId: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{formUnits.map(u => <SelectItem key={u.id} value={u.id}>{u.unitCode}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("maintenance.category")}>
              <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v as MaintenanceCategory }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(MAINTENANCE_CATEGORY_KEYS) as MaintenanceCategory[]).map(k => <SelectItem key={k} value={k}>{t(MAINTENANCE_CATEGORY_KEYS[k])}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
            <FormField label={t("maintenance.priority")}>
              <Select value={form.priority} onValueChange={v => setForm(f => ({ ...f, priority: v as MaintenancePriority }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(MAINTENANCE_PRIORITY_KEYS) as MaintenancePriority[]).map(k => <SelectItem key={k} value={k}>{t(MAINTENANCE_PRIORITY_KEYS[k])}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("maintenance.status")}>
              <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v as MaintenanceStatus }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(MAINTENANCE_STATUS_KEYS) as MaintenanceStatus[]).map(k => <SelectItem key={k} value={k}>{t(MAINTENANCE_STATUS_KEYS[k])}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
            <FormField label={t("maintenance.vendor")}>
              <Select value={form.assignedVendorId ?? "none"} onValueChange={v => setForm(f => ({ ...f, assignedVendorId: v === "none" ? null : v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("maintenance.unassigned")}</SelectItem>
                  {vendors.filter(v => v.status === "active").map(v => <SelectItem key={v.id} value={v.id}>{v.vendorName}</SelectItem>)}
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("maintenance.scheduledDate")}><DateInput value={form.scheduledDate ?? ""} onChange={value => setForm(f => ({ ...f, scheduledDate: value || null }))} /></FormField>
            <FormField label={t("maintenance.completedDate")}><DateInput value={form.completedDate ?? ""} onChange={value => setForm(f => ({ ...f, completedDate: value || null }))} /></FormField>
          </div>
          <FormField label={t("maintenance.internalNotes")}><Textarea value={form.internalNotes} onChange={e => setForm(f => ({ ...f, internalNotes: e.target.value }))} rows={3} /></FormField>
        </fieldset>
        <DialogFooter className="mt-6">
          <Button variant="outline" disabled={saving} onClick={onClose}>{t("action.cancel")}</Button>
          <Button disabled={saving} onClick={handleSave}>{t("action.save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
