import { Children, isValidElement, useId, useState, type ReactElement, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSettings } from "@/context/SettingsContext";
import { Table } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Part = ReactElement<{ children?: ReactNode }>;
type Column = ReactElement<{
  children?: ReactNode;
  sortKey?: string;
  sort?: { key: string | null; dir: string };
  onSort?: (key: string) => void;
}>;

function parts(children: ReactNode) {
  return Children.toArray(children).filter((child): child is Part => isValidElement(child));
}

// Opt in only flat, single-heading-row lists. Both layouts use the same translated
// headings, cells, sort callbacks and permission-gated actions.
export function RecordTable({ summary, children }: {
  summary: [string, string, string, string];
  children: [Part, Part];
}) {
  const mobile = useIsMobile();
  const listId = useId();
  const { t } = useSettings();
  const [expanded, setExpanded] = useState<React.Key | null>(null);
  const desktop = <Table className="record-table">{children}</Table>;
  if (!mobile) return desktop;

  const [header, body] = children;
  const columns: Column[] = parts(parts(header.props.children)[0]?.props.children);
  const rows = parts(body.props.children);
  const indices = summary.map(key => columns.findIndex(col => col.props.sortKey === key));
  if (indices.includes(-1) || rows.some(row => parts(row.props.children).length !== columns.length)) return desktop;

  const sorted = columns.find(({ props }) => props.sortKey && props.sortKey === props.sort?.key);
  const SortIcon = !sorted ? ArrowUpDown : sorted.props.sort?.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <>
      <div className="flex items-center justify-between border-b bg-muted/35 px-3 py-1 text-xs text-muted-foreground">
        <span>{columns[indices[0]].props.children}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" className="max-w-[65%] px-2">
              <SortIcon className="h-4 w-4" />
              <span className="truncate">{sorted?.props.children ?? t("list.sortBy")}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {columns.map(({ props }) => props.sortKey && (
              <DropdownMenuItem key={props.sortKey} onSelect={() => props.onSort?.(props.sortKey!)} className="min-h-10 justify-between gap-3">
                {props.children}
                {props.sortKey === sorted?.props.sortKey && <SortIcon className="h-4 w-4" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ul className="divide-y">
        {rows.map((row, index) => {
          const nameId = `${listId}-${index}`;
          const cells = parts(row.props.children);
          const [name, status, context, value] = indices.map(i => cells[i].props.children);
          const open = expanded === row.key;
          return (
            <li key={row.key} className="min-w-0 text-sm tabular-nums [overflow-wrap:anywhere]">
              <div className="flex items-center gap-1 py-3 pl-4 pr-1">
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-x-2 gap-y-1">
                  <div id={nameId} className="font-semibold">{name}</div>
                  <div className="max-w-36 justify-self-end text-right">{status}</div>
                  <div className="text-xs text-muted-foreground">{context}</div>
                  <div className="max-w-36 justify-self-end text-right text-xs font-medium">
                    {summary[3] === "outstanding" && <span className="text-muted-foreground">{t("list.balance")} </span>}
                    {value}
                  </div>
                </div>
                <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground"
                  aria-expanded={open} aria-describedby={nameId} aria-label={t("list.details")} title={t("list.details")}
                  onClick={() => setExpanded(open ? null : row.key)}>
                  <ChevronDown className={open ? "rotate-180" : ""} />
                </Button>
              </div>
              {open && (
                <dl className="space-y-2 bg-muted/30 px-4 py-3">
                  {cells.map((cell, index) => !indices.includes(index) && Children.toArray(cell.props.children).length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1" key={columns[index].props.sortKey ?? "actions"}>
                      <dt className="text-xs text-muted-foreground">{columns[index].props.children ?? t("table.action")}</dt>
                      <dd className="min-w-0 max-w-full text-right">{cell.props.children}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
