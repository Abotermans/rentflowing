import { NoResults } from "@/components/shared/NoResults";
import { isOpenTicket } from "@/lib/portfolioFollowUp";
import { ListHeader } from "@/components/shared/ListHeader";
import { RecordTable } from "@/components/shared/RecordTable";
import { matchesRecord } from "@/lib/recordSearch";
import { useState, useEffect } from "react";
import { useAppData } from "@/context/AppContext";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PriorityLabel } from "@/components/shared/PriorityLabel";
import { Wrench, Pencil, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/formatters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelectFilter } from "@/components/ui/multi-select-filter";
import {
  MAINTENANCE_STATUS_ICONS, MAINTENANCE_CATEGORY_ICONS, PRIORITY_ICONS, PRIORITY_CLASSES,
  PROPERTY_ICON, VENDOR_ICON,
} from "@/lib/filterIcons";
import { CircleDot, Tag, AlertTriangle as AlertTriangleIcon } from "lucide-react";
import { DeleteDialog } from "@/components/shared/DeleteDialog";
import { MaintenanceTicketDialog } from "@/components/maintenance/MaintenanceTicketDialog";
import { useToast } from "@/hooks/use-toast";
import { getTenantFullName } from "@/types";
import { MaintenanceTicket, MaintenanceCategory, MaintenancePriority, MaintenanceStatus, MAINTENANCE_CATEGORY_KEYS, MAINTENANCE_PRIORITY_KEYS, MAINTENANCE_STATUS_KEYS } from "@/types/maintenance";
import { useSettings } from "@/context/SettingsContext";
import { useTableSort, sortRows } from "@/hooks/use-table-sort";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { usePagination } from "@/hooks/use-pagination";
import { TablePagination } from "@/components/common/TablePagination";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";
import { usePortfolio } from "@/context/PortfolioContext";

export default function Maintenance() {
  const { tickets, properties, units, tenants, vendors, deleteTicket } = useAppData();
  const { toast } = useToast();
  const { t } = useSettings();
  const canWrite = usePortfolioWriteAccess();
  const { loading: portfolioLoading } = usePortfolio();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterCategory, setFilterCategory] = useState<string[]>([]);
  const [filterPriority, setFilterPriority] = useState<string[]>([]);
  const [filterProperty, setFilterProperty] = useState<string[]>([]);
  const [filterVendor, setFilterVendor] = useState<string[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceTicket | null>(null);
  const [prefillPropertyId, setPrefillPropertyId] = useState<string | undefined>(undefined);
  const [prefillUnitId, setPrefillUnitId] = useState<string | undefined>(undefined);

  type MSortKey = "title" | "property" | "unit" | "tenant" | "category" | "priority" | "status" | "vendor" | "created" | "scheduled";
  const { sort, toggle } = useTableSort<MSortKey>();

  const openAdd = () => {
    if (!canWrite) return;
    if (properties.length === 0) {
      toast({ title: t("common.validationError"), description: "Create a property before opening maintenance tickets.", variant: "destructive" });
      navigate("/properties");
      return;
    }
    if (units.length === 0) {
      toast({ title: t("common.validationError"), description: "Create a unit before opening maintenance tickets.", variant: "destructive" });
      navigate("/units");
      return;
    }
    setEditing(null);
    setPrefillPropertyId(undefined);
    setPrefillUnitId(undefined);
    setSheetOpen(true);
  };

  useEffect(() => {
    if (portfolioLoading) return;
    if (searchParams.get("create") === "1") {
      const propertyId = searchParams.get("propertyId") ?? undefined;
      const unitId = searchParams.get("unitId") ?? undefined;
      if (canWrite) {
        setEditing(null);
        setPrefillPropertyId(propertyId);
        setPrefillUnitId(unitId);
        setSheetOpen(true);
      }
      const next = new URLSearchParams(searchParams);
      next.delete("create");
      next.delete("propertyId");
      next.delete("unitId");
      setSearchParams(next, { replace: true });
    }
  }, [canWrite, portfolioLoading, searchParams, setSearchParams]);
  const openEdit = (ticket: MaintenanceTicket) => {
    if (!canWrite) return;
    setEditing(ticket);
    setPrefillPropertyId(undefined);
    setPrefillUnitId(undefined);
    setSheetOpen(true);
  };

  const handleDelete = async (id: string) => {
    await deleteTicket(id);
    toast({ title: t("maintenance.toastDeleted") });
  };

  const openOnly = searchParams.get("open") === "1";
  const filtered = tickets.filter(ticket => {
    if (openOnly && !isOpenTicket(ticket.status)) return false;
    const prop = properties.find(p => p.id === ticket.propertyId);
    const unit = units.find(u => u.id === ticket.unitId);
    const matchSearch = matchesRecord(search, ticket.title, prop?.name, unit?.unitCode);
    const matchStatus = filterStatus.length === 0 || filterStatus.includes(ticket.status);
    const matchCategory = filterCategory.length === 0 || filterCategory.includes(ticket.category);
    const matchPriority = filterPriority.length === 0 || filterPriority.includes(ticket.priority);
    const matchProperty = filterProperty.length === 0 || filterProperty.includes(ticket.propertyId);
    const matchVendor = filterVendor.length === 0 || (ticket.assignedVendorId ? filterVendor.includes(ticket.assignedVendorId) : false);
    return matchSearch && matchStatus && matchCategory && matchPriority && matchProperty && matchVendor;
  });

  const PRIORITY_ORDER: Record<MaintenancePriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const sorted = sortRows(filtered, sort, (ticket, key) => {
    const prop = properties.find(p => p.id === ticket.propertyId);
    const unit = units.find(u => u.id === ticket.unitId);
    const tenant = ticket.tenantId ? tenants.find(x => x.id === ticket.tenantId) : null;
    const vendor = ticket.assignedVendorId ? vendors.find(v => v.id === ticket.assignedVendorId) : null;
    switch (key) {
      case "title": return ticket.title;
      case "property": return prop?.name ?? "";
      case "unit": return unit?.unitCode ?? "";
      case "tenant": return tenant ? getTenantFullName(tenant) : "";
      case "category": return t(MAINTENANCE_CATEGORY_KEYS[ticket.category]);
      case "priority": return PRIORITY_ORDER[ticket.priority];
      case "status": return ticket.status;
      case "vendor": return vendor?.vendorName ?? "";
      case "created": return ticket.createdDate;
      case "scheduled": return ticket.scheduledDate;
    }
  });

  const { pageItems, page, pageSize, setPage, setPageSize, total, totalPages, from, to } = usePagination(sorted);

  return (
    <div className="page-shell">
      <ListHeader title={t("maintenance.title")}
        search={search} onSearch={setSearch} placeholder={t("maintenance.searchPlaceholder")}
        action={t("maintenance.add")} onAdd={canWrite ? openAdd : undefined} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={openOnly ? "default" : "outline"} aria-pressed={openOnly} onClick={() => {
            const next = new URLSearchParams(searchParams);
            if (openOnly) next.delete("open");
            else next.set("open", "1");
            setSearchParams(next, { replace: true });
          }}>{t("dashboard.openTickets")}</Button>
          <MultiSelectFilter
            label={t("filter.status")}
            icon={CircleDot}
            values={filterStatus}
            onChange={setFilterStatus}
            options={(Object.keys(MAINTENANCE_STATUS_KEYS) as MaintenanceStatus[]).map(s => ({
              value: s, label: t(MAINTENANCE_STATUS_KEYS[s]), icon: MAINTENANCE_STATUS_ICONS[s],
            }))}
          />
          <MultiSelectFilter
            label={t("maintenance.category")}
            icon={Tag}
            values={filterCategory}
            onChange={setFilterCategory}
            options={(Object.keys(MAINTENANCE_CATEGORY_KEYS) as MaintenanceCategory[]).map(c => ({
              value: c, label: t(MAINTENANCE_CATEGORY_KEYS[c]), icon: MAINTENANCE_CATEGORY_ICONS[c],
            }))}
          />
          <MultiSelectFilter
            label={t("maintenance.priority")}
            icon={AlertTriangleIcon}
            values={filterPriority}
            onChange={setFilterPriority}
            options={(Object.keys(MAINTENANCE_PRIORITY_KEYS) as MaintenancePriority[]).map(p => ({
              value: p, label: t(MAINTENANCE_PRIORITY_KEYS[p]), icon: PRIORITY_ICONS[p], iconClassName: PRIORITY_CLASSES[p],
            }))}
          />
          <MultiSelectFilter
            label={t("maintenance.property")}
            icon={PROPERTY_ICON}
            values={filterProperty}
            onChange={setFilterProperty}
            options={properties.map(p => ({ value: p.id, label: p.name, icon: PROPERTY_ICON }))}
          />
          <MultiSelectFilter
            label={t("maintenance.vendor")}
            icon={VENDOR_ICON}
            values={filterVendor}
            onChange={setFilterVendor}
            options={vendors.map(v => ({ value: v.id, label: v.vendorName, icon: VENDOR_ICON }))}
          />
        </div>
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {filtered.length} {t(filtered.length === 1 ? "reports.countTicket" : "maintenance.tickets")}
        </span>
      </div>

      {tickets.length === 0 ? (
        <EmptyState icon={Wrench} title={t("maintenance.empty")} description={t("maintenance.emptyDesc")} actionLabel={canWrite ? t("maintenance.add") : undefined} onAction={canWrite ? openAdd : undefined} />
      ) : filtered.length === 0 ? (
        <NoResults onReset={() => {
          setSearch("");
          setFilterStatus([]);
          setFilterCategory([]);
          setFilterPriority([]);
          setFilterProperty([]);
          setFilterVendor([]);
          const next = new URLSearchParams(searchParams);
          next.delete("open");
          setSearchParams(next, { replace: true });
        }} />
      ) : (
        <Card>
          <RecordTable summary={["title", "status", "property", "priority"]}>
            <TableHeader>
              <TableRow>
                <SortableTableHead sortKey="title" sort={sort} onSort={toggle}>{t("maintenance.titleField")}</SortableTableHead>
                <SortableTableHead sortKey="property" sort={sort} onSort={toggle}>{t("maintenance.property")}</SortableTableHead>
                <SortableTableHead sortKey="unit" sort={sort} onSort={toggle}>{t("maintenance.unit")}</SortableTableHead>
                <SortableTableHead sortKey="tenant" sort={sort} onSort={toggle}>{t("maintenance.tenant")}</SortableTableHead>
                <SortableTableHead sortKey="category" sort={sort} onSort={toggle}>{t("maintenance.category")}</SortableTableHead>
                <SortableTableHead sortKey="priority" sort={sort} onSort={toggle}>{t("maintenance.priority")}</SortableTableHead>
                <SortableTableHead sortKey="status" sort={sort} onSort={toggle}>{t("filter.status")}</SortableTableHead>
                <SortableTableHead sortKey="vendor" sort={sort} onSort={toggle}>{t("maintenance.vendor")}</SortableTableHead>
                <SortableTableHead sortKey="created" sort={sort} onSort={toggle}>{t("maintenance.created")}</SortableTableHead>
                <SortableTableHead sortKey="scheduled" sort={sort} onSort={toggle}>{t("maintenance.scheduled")}</SortableTableHead>
                {canWrite && <TableHead className="text-right">{t("maintenance.actions")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageItems.map(ticket => {
                const prop = properties.find(p => p.id === ticket.propertyId);
                const unit = units.find(u => u.id === ticket.unitId);
                const tenant = ticket.tenantId ? tenants.find(x => x.id === ticket.tenantId) : null;
                const vendor = ticket.assignedVendorId ? vendors.find(v => v.id === ticket.assignedVendorId) : null;
                return (
                  <TableRow key={ticket.id} className="cursor-pointer" onClick={() => navigate(`/maintenance/${ticket.id}`)}>
                    <TableCell className="text-muted-foreground">
                      <Link to={`/maintenance/${ticket.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>{ticket.title}</Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{prop ? <Link to={`/properties/${prop.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>{prop.name}</Link> : "—"}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{unit ? <Link to={`/units/${unit.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>{unit.unitCode}</Link> : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{tenant ? getTenantFullName(tenant) : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{t(MAINTENANCE_CATEGORY_KEYS[ticket.category])}</TableCell>
                    <TableCell><PriorityLabel priority={ticket.priority} /></TableCell>
                    <TableCell><StatusBadge status={ticket.status} /></TableCell>
                    <TableCell className="text-muted-foreground">{vendor ? <Link to={`/vendors/${vendor.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>{vendor.vendorName}</Link> : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(ticket.createdDate)}</TableCell>
                    <TableCell className="text-muted-foreground">{ticket.scheduledDate ? formatDate(ticket.scheduledDate) : "—"}</TableCell>
                    {canWrite && <TableCell className="text-right">
                      <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" onClick={() => openEdit(ticket)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <DeleteDialog
                          entityType="ticket"
                          entityId={ticket.id}
                          entityLabel={ticket.title}
                          onDelete={handleDelete}
                          title={t("maintenance.deleteTitle")}
                          description={t("maintenance.deleteItemDesc")}
                          cancelLabel={t("action.cancel")}
                          confirmLabel={t("action.delete")}
                          pendingLabel={t("action.deleting")}
                          trigger={<Button variant="ghost" size="icon" className="text-destructive" aria-label={`${t("action.delete")} ${ticket.title}`} title={`${t("action.delete")} ${ticket.title}`}><Trash2 className="h-3.5 w-3.5" /></Button>}
                        />
                      </div>
                    </TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </RecordTable>
          <TablePagination page={page} pageSize={pageSize} total={total} totalPages={totalPages} from={from} to={to} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </Card>
      )}

      <MaintenanceTicketDialog
        open={canWrite && sheetOpen}
        onOpenChange={setSheetOpen}
        editing={editing}
        prefillPropertyId={prefillPropertyId}
        prefillUnitId={prefillUnitId}
      />
    </div>
  );
}
