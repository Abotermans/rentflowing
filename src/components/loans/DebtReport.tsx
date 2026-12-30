import { DateInput } from "@/components/shared/DateInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Fragment, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, Download, Printer } from "lucide-react";
import { useLoans } from "@/hooks/use-loans";
import { useSettings } from "@/context/SettingsContext";
import { useAppData } from "@/context/AppContext";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableHead, TableCell, TableRow } from "@/components/ui/table";
import { financeReport } from "@/lib/loans/report";
import { awaitsPayoffConfirmation, nextDue, money } from "@/lib/loans/ledger";
import { paymentDate, validDay } from "@/lib/loans/schedule";
import { exportToCSV } from "@/lib/exportCsv";

export function DebtReport({ compact = false }: { compact?: boolean }) {
  const store = useLoans();
  const { properties, units } = useAppData();
  const { locale, t } = useSettings();
  const fr = locale === "fr";
  const unknown = fr ? "Inconnu" : "Unknown";
  const partial = fr ? "Partiel" : "Partial";
  const { today } = store;
  const [start, from] = useState(today.slice(0, 4) + "-01-01");
  const [end, to] = useState(today);
  const [params, setParams] = useSearchParams();
  const property = compact ? "" : (params.get("property") ?? "");
  const unit = property ? (params.get("unit") ?? "") : "";
  function filter(key: "property" | "unit", value: string) {
    const next = new URLSearchParams(params);
    if (key === "property") next.delete("unit");
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  const scopeName =
    [properties.find((p) => p.id === property)?.name, units.find((u) => u.id === unit)?.unitCode]
      .filter(Boolean)
      .join(" · ") || (fr ? "Tous les biens" : "All properties");
  const [expanded, expand] = useState("");
  const [forecast, show] = useState(false);
  if (store.loading || store.failed)
    return compact ? null : (
      <p role="status">
        {store.failed
          ? fr
            ? "Emprunts indisponibles"
            : "Loans unavailable"
          : fr
            ? "Chargement…"
            : "Loading…"}
      </p>
    );
  const loans = store.loans.filter(
    (l) =>
      l.status !== "draft" &&
      l.status !== "cancelled" &&
      (!property || l.shares.some((a) => a.propertyId === property && (!unit || a.unitId === unit))),
  );
  const currencies = [...new Set(loans.map((l) => l.currency))];
  const scope = property ? { propertyId: property, unitId: unit || undefined } : undefined;
  const first = today.slice(0, 7) + "-01";
  const monthEnd = (day: string) =>
    new Date(Date.parse(paymentDate(day, 1)) - 86400000).toISOString().slice(0, 10);
  if (compact) {
    const active = loans.filter((l) => l.status === "active");
    if (!active.length) return null;
    const late = active.filter((l) => (nextDue(l, today)?.dueDate ?? today) < today);
    return (
      <details open className="rounded-lg border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-semibold">
          {t("nav.loans")} ({active.length})
        </summary>
        {currencies.map((cur) => {
          const list = loans.filter((l) => l.currency === cur);
          const snapshot = financeReport(list, first, today);
          const month = financeReport(list, first, monthEnd(first));
          return (
            <div key={cur} className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
              <span>
                {fr ? "Capital restant : " : "Outstanding: "}
                <strong>
                  {snapshot.balance === null
                    ? snapshot.coverage === "partial" ? partial : unknown
                    : (snapshot.estimated ? "≈ " : "") + money(snapshot.balance, cur)}
                </strong>
              </span>
              <span>
                {fr ? "Échéances du mois : " : "Due this month: "}
                <strong>{money(month.total, cur)}</strong>
              </span>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-3 mt-2">
          {active
            .filter((l) => awaitsPayoffConfirmation(l, today))
            .map((l) => (
              <Link className="text-warning" key={l.id} to={"/loans/" + l.id}>
                {l.label} · {fr ? "Solde à confirmer" : "Confirm payoff"}
              </Link>
            ))}
          {late.map((l) => (
            <Link className="text-destructive" key={l.id} to={"/loans/" + l.id}>
              {l.label} · {fr ? "En retard" : "Overdue"}
            </Link>
          ))}
          <Link className="ml-auto text-primary" to="/reports?tab=loans">
            {fr ? "Voir le rapport" : "View report"}
          </Link>
        </div>
      </details>
    );
  }
  const headers = fr
    ? [
        "Période",
        "Devise",
        "Capital dû sur la période",
        "Intérêts",
        "Assurances et frais",
        "Total prévu",
        forecast ? "Solde prévu" : "Capital restant",
        "Suivi",
      ]
    : [
        "Period",
        "Currency",
        "Principal due",
        "Interest",
        "Insurance & fees",
        "Scheduled",
        forecast ? "Projected balance" : "Outstanding",
        "Tracking",
      ];
  if (!forecast) headers.push(fr ? "Débits nets enregistrés" : "Net recorded payments");
  const valid = forecast || (validDay(start) && validDay(end) && end >= start && end <= today);
  const rows = valid
    ? currencies.flatMap((cur) => {
        const list = loans.filter((l) => l.currency === cur);
        const periods = forecast ? Array.from({ length: 12 }, (_, i) => paymentDate(first, i)) : [start];
        return periods.map((day) => {
          const until = forecast ? monthEnd(day) : end;
          function amountsFor(group: typeof list) {
            const r = financeReport(group, day, until, scope, forecast ? today : undefined);
            const amount = (n: number | null) => n === null ? "" : (n / 100).toFixed(2);
            let tracking = forecast || r.estimated ? (fr ? "Estimé" : "Estimated") : fr ? "Enregistré" : "Recorded";
            if (r.coverage === "unknown") tracking = unknown;
            else if (r.coverage === "partial")
              tracking = partial + (r.estimated || forecast ? " · " + tracking : "") +
                (fr ? " · solde connu : " : " · known balance: ") + amount(r.knownBalance);
            else if (r.coverage === "notStarted") tracking = fr ? "Non débloqué" : "Not drawn";
            else if (r.incomplete) tracking += fr ? " · Historique incomplet" : " · Incomplete history";
            if (group.some((loan) => loan.revisionBlocked))
              tracking += fr ? " · Échéancier à vérifier" : " · Check schedule";
            const periodAmount = (n: number) => r.coverage === "unknown" ? "" : amount(n);
            const cells = [
              forecast ? day.slice(0, 7) : day + " / " + until,
              cur,
              periodAmount(r.scheduled.principal),
              periodAmount(r.scheduled.interest),
              periodAmount(r.scheduled.insurance + r.scheduled.fees),
              periodAmount(r.total),
              amount(r.balance),
              tracking,
            ];
            if (!forecast)
              cells.push(periodAmount(r.actual.principal + r.actual.interest + r.actual.insurance + r.actual.fees));
            return cells;
          }
          const cells = amountsFor(list);
          const key = [property, unit, day, until, cur, forecast].join(":");
          return { key, cells, details: () => list.map((loan) => ({ loan, values: amountsFor([loan]) })) };
        });
      })
    : [];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm print:hidden">
        <Select value={forecast ? "future" : "history"} onValueChange={(value) => show(value === "future")}>
          <SelectTrigger aria-label={fr ? "Période" : "Period"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="history">{fr ? "Historique" : "History"}</SelectItem>
            <SelectItem value="future">{fr ? "Prévisions sur 12 mois" : "12-month outlook"}</SelectItem>
          </SelectContent>
        </Select>
        {!forecast && (
          <>
            <DateInput aria-label={fr ? "Début" : "From"} value={start} max={end} onChange={from} />
            <DateInput aria-label={fr ? "Fin" : "To"} min={start} max={today} value={end} onChange={to} />
          </>
        )}
        <Select
          value={property || "all"}
          onValueChange={(value) => {
            filter("property", value === "all" ? "" : value);
          }}
        >
          <SelectTrigger aria-label={fr ? "Bien" : "Property"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{fr ? "Tous les biens" : "All properties"}</SelectItem>
            {properties.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {property && (
          <Select
            value={unit || "all"}
            onValueChange={(value) => filter("unit", value === "all" ? "" : value)}
          >
            <SelectTrigger aria-label={fr ? "Unité" : "Unit"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{fr ? "Bien entier" : "Whole property"}</SelectItem>
              {units
                .filter((u) => u.propertyId === property)
                .map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.unitCode}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={!rows.length}
          onClick={() =>
            exportToCSV(
              "loans",
              [fr ? "Périmètre" : "Scope", ...headers],
              rows.map((r) => [scopeName, ...r.cells]),
            )
          }
        >
          <Download />
          {t("action.export")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => window.print()}>
          <Printer />
          {t("action.print")}
        </Button>
      </div>
      <h2 className="font-semibold">
        {forecast ? (fr ? "Prévisions" : "Outlook") : fr ? "Historique" : "History"} · {scopeName}
      </h2>
      {!valid ? (
        <p role="alert">{fr ? "Vérifiez les dates." : "Check the dates."}</p>
      ) : !rows.length ? (
        <p>{fr ? "Aucun emprunt" : "No loans"}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {forecast
              ? fr
                ? "Échéances prévues par mois, échéances du jour incluses. Les impayés antérieurs restent dus."
                : "Scheduled payments by month, including payments due today. Past arrears remain outstanding."
              : fr
                ? "Les débits enregistrés excluent les estimations."
                : "Recorded payments exclude estimates."}
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                {headers.map((h, i) => (
                  <TableHead className={i >= 2 && i !== 7 ? "text-right" : ""} key={h}>
                    {h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ key, cells, details }) => {
                const open = expanded === key;
                const amounts = (values: string[]) =>
                  values.slice(1).map((v, index) => {
                    const monetary = index >= 1 && index !== 6;
                    return (
                      <TableCell
                        className={
                          monetary ? "whitespace-nowrap text-right tabular-nums" : "whitespace-nowrap"
                        }
                        key={index}
                      >
                        {monetary ? (v === "" ? "–" : money(Math.round(Number(v) * 100), values[1])) : v}
                      </TableCell>
                    );
                  });
                return (
                  <Fragment key={key}>
                    <TableRow>
                      <TableCell>
                        <button
                          type="button"
                          className="flex items-center gap-1 min-h-9 whitespace-nowrap font-medium hover:text-primary"
                          aria-expanded={open}
                          aria-label={
                            (fr ? "Détail par emprunt" : "Loan breakdown") +
                            " · " +
                            cells[0] +
                            " · " +
                            cells[1]
                          }
                          onClick={() => expand(open ? "" : key)}
                        >
                          <ChevronRight className={open ? "size-4 rotate-90" : "size-4"} aria-hidden />
                          {cells[0]}
                        </button>
                      </TableCell>
                      {amounts(cells)}
                    </TableRow>
                    {open &&
                      details().map(({ loan, values }) => (
                        <TableRow key={loan.id} className="bg-muted/30">
                          <TableCell className="pl-9">
                            <Link
                              className="block max-w-56 break-words hover:text-primary"
                              to={"/loans/" + loan.id}
                            >
                              {loan.label}
                              <span className="block text-xs text-muted-foreground">{loan.reference}</span>
                            </Link>
                          </TableCell>
                          {amounts(values)}
                        </TableRow>
                      ))}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  );
}
