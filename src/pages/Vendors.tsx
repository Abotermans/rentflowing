import { NoResults } from "@/components/shared/NoResults";
import { ListHeader } from "@/components/shared/ListHeader";
import { RecordTable } from "@/components/shared/RecordTable";
import { matchesRecord } from "@/lib/recordSearch";
import { useState } from "react";
import { useAppData } from "@/context/AppContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { HardHat, Pencil, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelectFilter } from "@/components/ui/multi-select-filter";
import { VENDOR_STATUS_ICONS } from "@/lib/filterIcons";
import { CircleCheck } from "lucide-react";
import { Dialog, DialogHeader, DialogTitle, } from "@/components/ui/dialog";
import { FormDialogContent as DialogContent, FormDialogFooter as DialogFooter } from "@/components/shared/FormDialog";
import { DeleteDialog } from "@/components/shared/DeleteDialog";
import { useToast } from "@/hooks/use-toast";
import { Vendor, VendorStatus, TRADE_CATEGORIES } from "@/types/maintenance";
import { useSettings } from "@/context/SettingsContext";
import { useTableSort, sortRows } from "@/hooks/use-table-sort";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { usePagination } from "@/hooks/use-pagination";
import { TablePagination } from "@/components/common/TablePagination";
import { isValidEmail } from "@/lib/validation";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";

type VendorFormData = Omit<Vendor, "id">;

export default function Vendors() {
  const { vendors, addVendorPersisted, updateVendor, deleteVendor } = useAppData();
  const { toast } = useToast();
  const { t } = useSettings();
  const canWrite = usePortfolioWriteAccess();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"vendorName" | "email", string>>>({});

  type VSortKey = "name" | "trade" | "contact" | "email" | "phone" | "status";
  const { sort, toggle } = useTableSort<VSortKey>();

  const emptyForm: VendorFormData = {
    vendorName: "", tradeCategory: "General Maintenance", contactName: "",
    email: "", phone: "", address: "", notes: "", status: "active",
  };
  const [form, setForm] = useState<VendorFormData>({ ...emptyForm });

  const openAdd = () => { if (!canWrite) return; setEditing(null); setForm({ ...emptyForm }); setErrors({}); setSheetOpen(true); };
  const openEdit = (v: Vendor) => { if (!canWrite) return; setEditing(v); const { id, ...rest } = v; setForm(rest); setErrors({}); setSheetOpen(true); };

  const handleSave = async () => {
    if (!canWrite) return;
    const nextErrors: Partial<Record<"vendorName" | "email", string>> = {};
    if (!form.vendorName.trim()) nextErrors.vendorName = t("common.mandatoryField");
    if (form.email.trim() && !isValidEmail(form.email)) nextErrors.email = t("common.invalidEmail");
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast({ title: t("common.validationError"), description: t("common.fixHighlightedFields"), variant: "destructive" });
      return;
    }
    try {
      if (editing) {
        await updateVendor({ ...editing, ...form });
        toast({ title: "Vendor updated" });
      } else {
        await addVendorPersisted(form);
        toast({ title: "Vendor added" });
      }
    } catch (err) {
      toast({ title: "Validation Error", description: err instanceof Error ? err.message : "Vendor could not be saved.", variant: "destructive" });
      return;
    }
    setSheetOpen(false);
  };

  const handleDelete = async (id: string) => {
    await deleteVendor(id);
    toast({ title: t("vendors.toastDeleted") });
  };

  const filtered = vendors.filter(v => {
    const matchSearch = matchesRecord(search, v.vendorName, v.tradeCategory, v.contactName, v.email, v.phone);
    const matchStatus = filterStatus.length === 0 || filterStatus.includes(v.status);
    return matchSearch && matchStatus;
  });

  const sorted = sortRows(filtered, sort, (v, key) => {
    switch (key) {
      case "name": return v.vendorName;
      case "trade": return v.tradeCategory;
      case "contact": return v.contactName;
      case "email": return v.email;
      case "phone": return v.phone;
      case "status": return v.status;
    }
  });

  const { pageItems, page, pageSize, setPage, setPageSize, total, totalPages, from, to } = usePagination(sorted);

  return (
    <div className="page-shell">
      <ListHeader title={t("vendors.title")}
        search={search} onSearch={setSearch} placeholder={t("vendors.searchPlaceholder")}
        action={t("vendors.add")} onAdd={canWrite ? openAdd : undefined} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <MultiSelectFilter
            label={t("vendors.status")}
            icon={CircleCheck}
            values={filterStatus}
            onChange={setFilterStatus}
            options={[
              { value: "active", label: t("status.active"), icon: VENDOR_STATUS_ICONS.active },
              { value: "inactive", label: t("status.inactive"), icon: VENDOR_STATUS_ICONS.inactive },
            ]}
          />
        </div>
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {filtered.length} {t(filtered.length === 1 ? "reports.vendor" : "vendors.title").toLowerCase()}
        </span>
      </div>

      {vendors.length === 0 ? (
        <EmptyState icon={HardHat} title={t("vendors.empty")} description={t("vendors.emptyDesc")} actionLabel={canWrite ? t("vendors.add") : undefined} onAction={canWrite ? openAdd : undefined} />
      ) : filtered.length === 0 ? (
        <NoResults onReset={() => {
          setSearch("");
          setFilterStatus([]);
        }} />
      ) : (
        <Card>
          <RecordTable summary={["name", "status", "trade", "phone"]}>
            <TableHeader>
              <TableRow>
                <SortableTableHead sortKey="name" sort={sort} onSort={toggle}>{t("vendors.vendorName")}</SortableTableHead>
                <SortableTableHead sortKey="trade" sort={sort} onSort={toggle}>{t("vendors.trade")}</SortableTableHead>
                <SortableTableHead sortKey="contact" sort={sort} onSort={toggle}>{t("vendors.contact")}</SortableTableHead>
                <SortableTableHead sortKey="email" sort={sort} onSort={toggle}>{t("vendors.email")}</SortableTableHead>
                <SortableTableHead sortKey="phone" sort={sort} onSort={toggle}>{t("vendors.phone")}</SortableTableHead>
                <SortableTableHead sortKey="status" sort={sort} onSort={toggle}>{t("vendors.status")}</SortableTableHead>
                {canWrite && <TableHead className="text-right">{t("vendors.actions")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageItems.map(v => (
                <TableRow key={v.id} className="cursor-pointer" onClick={() => navigate(`/vendors/${v.id}`)}>
                  <TableCell className="text-muted-foreground"><Link to={`/vendors/${v.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>{v.vendorName}</Link></TableCell>
                  <TableCell className="text-muted-foreground">{v.tradeCategory}</TableCell>
                  <TableCell className="text-muted-foreground">{v.contactName}</TableCell>
                  <TableCell className="text-muted-foreground">{v.email}</TableCell>
                  <TableCell className="text-muted-foreground">{v.phone}</TableCell>
                  <TableCell><StatusBadge status={v.status} /></TableCell>
                  {canWrite && <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${v.vendorName}`} title={`Edit ${v.vendorName}`} onClick={e => { e.stopPropagation(); openEdit(v); }}><Pencil className="h-3.5 w-3.5" /></Button>
                      <DeleteDialog
                        entityType="vendor"
                        entityId={v.id}
                        entityLabel={v.vendorName}
                        onDelete={handleDelete}
                        title={t("vendors.deleteTitle")}
                        description={t("vendors.deleteItemDesc")}
                        cancelLabel={t("action.cancel")}
                        confirmLabel={t("action.delete")}
                        pendingLabel={t("action.deleting")}
                        trigger={<Button variant="ghost" size="icon" className="text-destructive" aria-label={`${t("action.delete")} ${v.vendorName}`} title={`${t("action.delete")} ${v.vendorName}`} onClick={e => e.stopPropagation()}><Trash2 className="h-3.5 w-3.5" /></Button>}
                      />
                    </div>
                  </TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </RecordTable>
          <TablePagination page={page} pageSize={pageSize} total={total} totalPages={totalPages} from={from} to={to} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </Card>
      )}

      <Dialog open={canWrite && sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? t("vendors.edit") : t("vendors.add")}</DialogTitle></DialogHeader>
          <div className="space-y-4 mt-6">
            <FormField label={t("vendors.vendorName")} required error={errors.vendorName}>
              <Input value={form.vendorName} aria-invalid={!!errors.vendorName} onChange={e => setForm(f => ({ ...f, vendorName: e.target.value }))} />
            </FormField>
            <FormField label={t("vendors.tradeCategory")}>
              <Select value={form.tradeCategory} onValueChange={v => setForm(f => ({ ...f, tradeCategory: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TRADE_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </FormField>
            <FormField label={t("vendors.contactName")}><Input value={form.contactName} onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))} /></FormField>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label={t("vendors.email")} error={errors.email}>
                <Input type="email" value={form.email} aria-invalid={!!errors.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </FormField>
              <FormField label={t("vendors.phone")}><Input type="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></FormField>
            </div>
            <FormField label={t("vendors.address")}><Input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} /></FormField>
            <FormField label={t("vendors.status")}>
              <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v as VendorStatus }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active"><StatusBadge status="active" /></SelectItem>
                  <SelectItem value="inactive"><StatusBadge status="inactive" /></SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label={t("common.notes")}><Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} /></FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSheetOpen(false)}>{t("action.cancel")}</Button>
            <Button onClick={handleSave}>{editing ? t("action.save") : t("vendors.add")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
