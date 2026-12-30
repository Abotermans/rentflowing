import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight } from "lucide-react";
import { useSettings } from "@/context/SettingsContext";
import { PAGE_SIZE_OPTIONS } from "@/hooks/use-pagination";

interface TablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
}

export function TablePagination({
  page,
  pageSize,
  total,
  totalPages,
  from,
  to,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
}: TablePaginationProps) {
  const { t } = useSettings();
  if (total === 0) return null;

  const showNav = totalPages > 1;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-b-lg border-t bg-card px-3 py-2 text-xs text-muted-foreground sm:text-sm">
      <div className="flex items-center gap-2">
        <span>{t("pagination.rowsPerPage")}</span>
        <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))}>
          <SelectTrigger aria-label={t("pagination.rowsPerPage")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizeOptions.map((n) => (
              <SelectItem key={n} value={String(n)}>{n}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-4">
        <span role="status" className="tabular-nums whitespace-nowrap">
          {from}–{to} {t("pagination.of")} {total}
        </span>
        {showNav && (
          <div className="flex items-center gap-0.5 sm:gap-1">
            <Button type="button" variant="ghost" size="icon" disabled={page === 1} onClick={() => onPageChange(1)} aria-label={t("pagination.first")} title={t("pagination.first")}>
              <ChevronsLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" disabled={page === 1} onClick={() => onPageChange(page - 1)} aria-label={t("pagination.previous")} title={t("pagination.previous")}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="tabular-nums whitespace-nowrap px-1 sm:px-2">
              {t("pagination.page")} {page} / {totalPages}
            </span>
            <Button type="button" variant="ghost" size="icon" disabled={page === totalPages} onClick={() => onPageChange(page + 1)} aria-label={t("pagination.next")} title={t("pagination.next")}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" disabled={page === totalPages} onClick={() => onPageChange(totalPages)} aria-label={t("pagination.last")} title={t("pagination.last")}>
              <ChevronsRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
