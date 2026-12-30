import { LoadingState, LoadError } from "@/components/shared/PageState";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowDown, ArrowUp } from "lucide-react";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { useTableSort, sortRows } from "@/hooks/use-table-sort";
import { useState, useLayoutEffect, useRef } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useLoans, type LoanStore } from "@/hooks/use-loans";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { ListHeader } from "@/components/shared/ListHeader";
import { StatusPill } from "@/components/shared/StatusBadge";
import { LoanDialog } from "@/components/loans/LoanDialog";
import { LoanDetail } from "@/components/loans/LoanDetail";
import { assignedDuring, financeReport, sharesAt, nextDueInScope } from "@/lib/loans/report";
import { awaitsPayoffConfirmation, currentRate, balanceOn, money } from "@/lib/loans/ledger";
import { formatDate } from "@/lib/formatters";

export default function Loans() {
  const store = useLoans(true);
  const fr = useSettings().locale === "fr";
  if (store.loading) return <LoadingState label={fr ? "Chargement des emprunts…" : "Loading loans…"} />;
  if (store.failed)
    return (
      <div className="page-shell">
        <h1 className="page-title">{fr ? "Emprunts" : "Loans"}</h1>
        <LoadError retry={store.reload} title={store.missing
            ? fr
              ? "Le module Emprunts n’est pas encore installé sur ce serveur."
              : "Loans are not installed on this server yet."
            : fr
              ? "Impossible de charger les emprunts."
              : "Loans could not be loaded."} />
      </div>
    );
  return <LoanPage key={store.portfolio!.id} store={store} />;
}

function LoanPage({ store }: { store: LoanStore }) {
  const { id } = useParams();
  const listRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(true);
  useLayoutEffect(() => {
    const node = listRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 1000));
    observer.observe(node);
    return () => observer.disconnect();
  }, [id]);
  const navigate = useNavigate();
  const { properties, units } = useAppData();
  const { t, locale } = useSettings();
  const fr = locale === "fr";
  const [query, search] = useState("");
  const [adding, add] = useState(false);
  const [property, setProperty] = useState("");
  const [status, setStatus] = useState("");
  const [bank, setBank] = useState("");
  const sortKeys = ["label", "lender", "assets", "balance", "next", "rate", "end", "status"] as const;
  const { sort, toggle } = useTableSort<(typeof sortKeys)[number]>("next");
  const { loans, today } = store;
  if (id) {
    const loan = loans.find((l) => l.id === id);
    return loan ? (
      <LoanDetail key={id} loan={loan} store={store} />
    ) : (
      <Link to="/loans">
        {fr ? "Emprunt introuvable. Retour aux emprunts" : "Loan not found. Back to loans"}
      </Link>
    );
  }
  const names = fr
    ? { draft: "Brouillon", active: "Actif", repaid: "Remboursé", cancelled: "Annulé" }
    : { draft: "Draft", active: "Active", repaid: "Repaid", cancelled: "Cancelled" };
  const titles = fr
    ? [
        "Emprunt",
        "Prêteur",
        "Biens et unités",
        "Capital restant",
        "Prochaine échéance",
        "Taux",
        "Fin",
        "Statut",
      ]
    : ["Loan", "Lender", "Assets", "Outstanding", "Next due", "Rate", "Maturity", "Status"];
  const direction =
    sort.dir === "asc"
      ? fr
        ? "Passer en ordre décroissant"
        : "Sort descending"
      : fr
        ? "Passer en ordre croissant"
        : "Sort ascending";
  const scope = property ? { propertyId: property } : undefined;
  const unitLabels = new Map(units.map((u) => [u.id, u.unitCode]));
  const buildings = new Map(properties.map((p) => [p.id, p.name]));
  const candidates = loans
    .filter((l) => (!status || l.status === status) && (!bank || bank === l.lender))
    .map((l) => {
      const activeShares = sharesAt(l, today < l.terms.balanceDate ? l.terms.balanceDate : today);
      const current = !property || activeShares.some((s) => s.propertyId === property);
      const due = nextDueInScope(l, today, scope);
      // A past or upcoming bill can belong to a different asset than today's balance.
      const assets = (!current && due ? sharesAt(l, due.dueDate) : activeShares)
        .filter((s) => !property || s.propertyId === property);
      const labels = assets.map((s) => (s.unitId ? unitLabels.get(s.unitId) : buildings.get(s.propertyId)));
      return { l, assets, labels, due, current };
    })
    .filter(
      ({ l, assets, labels }) =>
        [l.label, l.lender, l.reference, ...labels, ...assets.map((a) => buildings.get(a.propertyId))]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    );
  const month = today.slice(0, 7);
  const monthEnd = month + "-" + new Date(Date.UTC(+today.slice(0, 4), +month.slice(5), 0)).getUTCDate();
  const yearStart = today.slice(0, 4) + "-01-01";
  const rows = candidates.filter(({ current, due }) => current || due);
  // The current list can be empty even when a former asset incurred interest this year.
  const summary = scope
    ? candidates.filter(({ l, current, due }) =>
        current || due || assignedDuring(l, yearStart, monthEnd, scope),
      )
    : rows;
  const sorted = sortRows(
    rows.map((row) => {
      const { l, labels, due } = row;
      const total = balanceOn(l, today);
      const balance = scope && total !== null ? financeReport([l], today, today, scope).balance : total;
      return {
        ...row,
        balance,
        order: {
          label: l.label,
          lender: l.lender,
          assets: labels[0],
          balance: balance === null ? null : l.currency + String(balance).padStart(16, "0"),
          next: due?.dueDate,
          rate: currentRate(l, today),
          end: l.terms.maturity,
          status: names[l.status],
        },
      };
    }),
    sort,
    (row, k) => row.order[k],
  );
  const filters = [
    {
      label: fr ? "Tous les biens" : "All properties",
      value: property,
      set: setProperty,
      items: properties.map((p) => [p.id, p.name]),
    },
    {
      label: fr ? "Tous les prêteurs" : "All lenders",
      value: bank,
      set: setBank,
      items: [...new Set(loans.map((l) => l.lender))].sort().map((b) => [b, b]),
    },
    {
      label: fr ? "Tous les statuts" : "All statuses",
      value: status,
      set: setStatus,
      items: Object.entries(names),
    },
  ];
  return (
    <div ref={listRef} className="min-w-0 space-y-4">
      <ListHeader
        title={t("nav.loans")}
        search={query}
        onSearch={search}
        action={fr ? "Ajouter un emprunt" : "Add loan"}
        onAdd={store.writable ? () => add(true) : undefined}
      />
      {loans.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <Select
              key={f.label}
              value={f.value ? `filter:${f.value}` : "all"}
              onValueChange={(value) => f.set(value === "all" ? "" : value.replace(/^filter:/, ""))}
            >
              <SelectTrigger aria-label={f.label}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{f.label}</SelectItem>
                {f.items.map(([k, v]) => (
                  <SelectItem key={k} value={`filter:${k}`}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          {(query || property || bank || status) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                search("");
                setProperty("");
                setStatus("");
                setBank("");
              }}
            >
              {fr ? "Tout effacer" : "Clear all"}
            </Button>
          )}
          {compact && rows.length > 1 && (
            <div className="flex items-center gap-1">
              <Select
                value={sort.key ?? "next"}
                onValueChange={(value) => toggle(value as (typeof sortKeys)[number])}
              >
                <SelectTrigger aria-label={fr ? "Trier par" : "Sort by"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sortKeys.map((k, i) => (
                    <SelectItem value={k} key={k}>
                      {titles[i]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                className="size-9"
                variant="outline"
                size="icon"
                title={direction}
                aria-label={direction}
                onClick={() => toggle(sort.key ?? "next")}
              >
                {sort.dir === "asc" ? <ArrowUp /> : <ArrowDown />}
              </Button>
            </div>
          )}
        </div>
      )}
      {[...new Set(summary.map((r) => r.l.currency))].map((cur) => {
        const list = summary.map((r) => r.l).filter((l) => l.currency === cur);
        const year = financeReport(list, yearStart, today, scope);
        const period = financeReport(list, month + "-01", monthEnd, scope);
        return (
          <dl
            key={cur}
            aria-label={cur}
            className={
              compact
                ? "grid gap-y-1 gap-x-6 rounded-lg border bg-card px-3 py-2 sm:grid-cols-2"
                : "grid gap-3 grid-cols-4"
            }
          >
            {[
              [
                fr ? "Capital restant dû" : "Outstanding",
                year.balance === null
                  ? fr ? "Inconnu" : "Unknown"
                  : money(year.balance, cur) + (year.estimated ? (fr ? " (estimé)" : " (est.)") : ""),
              ],
              [fr ? "Échéances du mois" : "Due this month", money(period.total, cur)],
              [
                fr ? "Intérêts prévus à ce jour (année)" : "Scheduled interest YTD",
                year.coverage === "unknown" ? "–" : money(year.scheduled.interest, cur) +
                  (year.incomplete ? (fr ? " (partiel)" : " (partial)") : ""),
              ],
              [
                fr ? "Emprunts actifs" : "Active loans",
                rows.filter(({ l, current }) => current && l.currency === cur && l.status === "active")
                  .length + " · " + cur,
              ],
            ].map(([label, value]) => (
              <div
                className={
                  compact
                    ? "flex flex-wrap items-baseline justify-between gap-x-2 text-sm"
                    : "rounded-lg border bg-card p-4"
                }
                key={label}
              >
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd
                  className={
                    "font-semibold tabular-nums [overflow-wrap:anywhere] " +
                    (compact ? "ml-auto" : "mt-1 text-lg")
                  }
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        );
      })}
      {property && (
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Montants limités à la part du bien sélectionné."
            : "Amounts reflect the selected property’s share."}
          {rows.some((row) => !row.current) && (fr
            ? " Les échéances suivent la répartition à leur date. Le capital restant suit la répartition actuelle."
            : " Instalments follow the allocation on their due date. Outstanding principal follows the current allocation.")}
        </p>
      )}
      {!rows.length ? (
        <p className="py-8 text-center text-muted-foreground">
          {loans.length
            ? fr
              ? "Aucun résultat"
              : "No results"
            : fr
              ? "Aucun emprunt dans ce portefeuille."
              : "No loans in this portfolio."}
        </p>
      ) : (
        <div className="rounded-lg border bg-card">
          {compact ? (
            <div className="divide-y">
              {sorted.map(({ l, balance, due, labels, order }) => (
                <Link
                  className="block p-3 text-sm [overflow-wrap:anywhere] hover:text-primary focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-ring"
                  key={l.id}
                  to={"/loans/" + l.id}
                >
                  <div className="flex items-start justify-between gap-2">
                    <strong className="break-words min-w-0">{l.label}</strong>
                    <StatusPill
                      tone={
                        awaitsPayoffConfirmation(l, today)
                          ? "warning"
                          : l.status === "active"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {awaitsPayoffConfirmation(l, today)
                        ? fr
                          ? "Solde à confirmer"
                          : "Payoff unconfirmed"
                        : names[l.status]}
                    </StatusPill>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    {l.reference} · {l.lender} · {labels[0]} {labels.length > 1 && "+" + (labels.length - 1)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {titles[5]}{" "}
                    {order.rate.toLocaleString(fr ? "fr-BE" : "en-GB", { maximumFractionDigits: 6 })}% ·{" "}
                    {titles[6]} {formatDate(l.terms.maturity)}
                  </p>
                  {balance !== null && (
                    <p className="mt-2 flex flex-wrap justify-between gap-1">
                      {fr ? "Capital restant" : "Outstanding"}
                      <strong>
                        {l.tracking === "scheduled" ? "≈ " : ""}
                        {money(balance, l.currency)}
                      </strong>
                    </p>
                  )}
                  {due && (
                    <p
                      className={
                        "flex flex-wrap justify-between gap-1 " +
                        (due.dueDate < today ? "text-destructive" : "")
                      }
                    >
                      {due.dueDate < today ? (fr ? "En retard" : "Overdue") : fr ? "Échéance" : "Due"} ·{" "}
                      {formatDate(due.dueDate)}
                      <span>{money(due.amount, l.currency)}</span>
                    </p>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  {titles.map((h, i) => (
                    <SortableTableHead
                      align={i >= 3 && i <= 5 ? "right" : "left"}
                      key={h}
                      sortKey={sortKeys[i]}
                      sort={sort}
                      onSort={toggle}
                    >
                      {h}
                    </SortableTableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(({ l, labels, balance, due }) => {
                  const matured = awaitsPayoffConfirmation(l, today);
                  return (
                    <TableRow
                      className="cursor-pointer"
                      key={l.id}
                      onClick={() => navigate("/loans/" + l.id)}
                    >
                      <TableCell>
                        <Link
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium hover:text-primary"
                          to={"/loans/" + l.id}
                        >
                          {l.label}
                        </Link>
                        <div className="text-xs text-muted-foreground">{l.reference}</div>
                      </TableCell>
                      <TableCell>{l.lender}</TableCell>
                      <TableCell>
                        {labels[0]}
                        {labels.length > 1 && (
                          <details onClick={(e) => e.stopPropagation()}>
                            <summary
                              aria-label={
                                (fr ? "Autres biens et unités : " : "Other financed assets: ") + l.label
                              }
                              className="cursor-pointer text-primary"
                            >
                              +{labels.length - 1}
                            </summary>
                            {labels.slice(1).join(", ")}
                          </details>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {balance === null
                          ? "–"
                          : (l.tracking === "scheduled" ? "≈ " : "") + money(balance, l.currency)}
                      </TableCell>
                      <TableCell
                        className={
                          "text-right tabular-nums " + (due && due.dueDate < today ? "text-destructive" : "")
                        }
                      >
                        {due ? (
                          <>
                            {money(due.amount, l.currency)}
                            <div className="text-xs">{formatDate(due.dueDate)}</div>
                          </>
                        ) : (
                          "–"
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {currentRate(l, today).toLocaleString(fr ? "fr-BE" : "en-GB", {
                          maximumFractionDigits: 6,
                        })}
                        %
                      </TableCell>
                      <TableCell>{formatDate(l.terms.maturity)}</TableCell>
                      <TableCell>
                        <StatusPill
                          tone={
                            matured
                              ? "warning"
                              : l.status === "active"
                                ? "success"
                                : l.status === "repaid"
                                  ? "info"
                                  : "neutral"
                          }
                        >
                          {matured ? (fr ? "Solde à confirmer" : "Payoff unconfirmed") : names[l.status]}
                        </StatusPill>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}
      {adding && <LoanDialog store={store} onClose={() => add(false)} />}
    </div>
  );
}
