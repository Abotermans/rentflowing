import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, Printer } from "lucide-react";
import { BarChart, Bar, Cell, XAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { useLoans } from "@/hooks/use-loans";
import { useCostPayments } from "@/hooks/use-cost-payments";
import { useIntegrityState } from "@/hooks/use-integrity-state";
import { useSettings } from "@/context/SettingsContext";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableHead, TableCell, TableRow } from "@/components/ui/table";
import { cashOutlook, type MonthFlow } from "@/lib/loans/forecast";
import { recordedCash } from "@/lib/loans/cash";
import { money } from "@/lib/loans/ledger";
import { paymentDate } from "@/lib/loans/schedule";
import { exportToCSV } from "@/lib/exportCsv";

export function CashReport() {
  const { locale, t } = useSettings();
  const fr = locale === "fr";
  const store = useLoans();
  const { payments, reload } = useCostPayments(store.portfolio?.id);
  const data = useIntegrityState();
  const [params, setParams] = useSearchParams();
  const property = params.get("property") ?? "";
  const unit = params.get("unit") ?? "";
  const [forecast, show] = useState(true);
  const { today, loans } = store;
  const first = today.slice(0, 7) + "-01";
  const report = useMemo(() => {
    if (!payments || store.loading || store.failed) return;
    const scope = property ? { propertyId: property, unitId: unit || undefined } : undefined;
    if (forecast) return cashOutlook(data, loans, payments, today, scope);
    const currencies = new Set(
      data.properties.filter((p) => !property || p.id === property).map((p) => p.currencyCode),
    );
    const byCurrency = new Map<string, MonthFlow[]>();
    const start = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 12, 1))
      .toISOString()
      .slice(0, 10);
    let estimated = false;
    const warnings = new Set<string>();
    for (const cur of currencies) {
      byCurrency.set(
        cur,
        Array.from({ length: 12 }, (_, i) => {
          const date = paymentDate(start, i);
          const end =
            date === first
              ? today
              : new Date(Date.parse(paymentDate(date, 1)) - 86400000).toISOString().slice(0, 10);
          const r = recordedCash(data, loans, payments, cur, date, end, scope);
          r.warnings.forEach(id => warnings.add(id));
          estimated ||= r.estimated;
          return { ...r, month: date.slice(0, 7) };
        }),
      );
    }
    return { byCurrency, warnings, estimated };
  }, [payments, loans, property, unit, data, forecast, today, first, store.loading, store.failed]);
  if (store.failed || payments === null)
    return (
      <p role="alert">
        {fr ? "Trésorerie indisponible." : "Cash flow unavailable."}
        <Button
          variant="link"
          onClick={() => {
            reload();
            store.reload();
          }}
        >
          {fr ? "Réessayer" : "Retry"}
        </Button>
      </p>
    );
  if (!report) return <p role="status">{fr ? "Calcul en cours…" : "Calculating…"}</p>;
  const headers = fr
    ? ["Mois", "Devise", "Loyers et charges", "Dépenses", "Emprunts", "Solde"]
    : ["Month", "Currency", "Rental receipts", "Costs", "Loan payments", "Net"];
  const moneyRow = (r: MonthFlow) => [r.income, r.expenses, r.repayments, r.net];
  const list = [...report.byCurrency.entries()];
  const missingPayments = list.some(([, rows]) => rows.some(row => row.repayments === null));
  const title = forecast
    ? fr
      ? "Trésorerie prévue"
      : "Forecast cash flow"
    : fr
      ? "Trésorerie enregistrée"
      : "Recorded cash flow";
  const monthName = (month: string) =>
    new Date(month + "-01T00:00:00Z").toLocaleDateString(fr ? "fr-BE" : "en-GB", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });
  const propertyName = data.properties.find((p) => p.id === property)?.name;
  const unitName = data.units.find((u) => u.id === unit)?.unitCode;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2 print:hidden">
        <Select value={forecast ? "forecast" : "past"} onValueChange={(value) => show(value === "forecast")}>
          <SelectTrigger aria-label={fr ? "Période" : "Period"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="forecast">{fr ? "Prévisions sur 12 mois" : "12-month forecast"}</SelectItem>
            <SelectItem value="past">{fr ? "12 derniers mois" : "Last 12 months"}</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={property || "all"}
          onValueChange={(value) => {
            const next = new URLSearchParams(params);
            next.delete("unit");
            next.set("property", value === "all" ? "" : value);
            setParams(next, { replace: true });
          }}
        >
          <SelectTrigger aria-label={fr ? "Bien" : "Property"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{fr ? "Tous les biens" : "All properties"}</SelectItem>
            {data.properties.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {property && (
          <Select
            value={unit || "all"}
            onValueChange={(value) => {
              const next = new URLSearchParams(params);
              next.set("unit", value === "all" ? "" : value);
              setParams(next, { replace: true });
            }}
          >
            <SelectTrigger aria-label={fr ? "Unité" : "Unit"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{fr ? "Bien entier" : "Whole property"}</SelectItem>
              {data.units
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
          disabled={!list.length || !!report.warnings.size || missingPayments}
          onClick={() =>
            exportToCSV(
              forecast ? "cash-forecast" : "cash-recorded",
              [fr ? "Périmètre" : "Scope", ...headers],
              list.flatMap(([cur, rows]) =>
                rows.map((r) => [
                  [title, propertyName, unitName].filter(Boolean).join(" · "),
                  r.month,
                  cur,
                  ...moneyRow(r).map((n) => n === null ? "" : (n / 100).toFixed(2)),
                ]),
              ),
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
      <h2 className="font-semibold">{[title, propertyName, unitName].filter(Boolean).join(" · ")}</h2>
      <p className="text-sm text-muted-foreground">
        {forecast
          ? fr
            ? "À partir d’aujourd’hui, mois en cours inclus. Les loyers sont supposés encaissés à échéance. Hors impayés antérieurs et nouveaux financements."
            : "From today, including this month. Assumes rent is received when due. Excludes earlier arrears and loan proceeds."
          : fr
            ? "Encaissements affectés et débits enregistrés uniquement. Hors garanties et estimations."
            : "Allocated receipts and recorded payments only. Excludes deposits and estimates."}
      </p>
      {missingPayments && <p className="text-sm text-warning">
        {fr ? "Les remboursements antérieurs à la reprise du solde sont inconnus." : "Payments before the imported loan balance are unknown."}
      </p>}
      {"estimated" in report && report.estimated && (
        <p className="text-sm text-warning">
          {fr
            ? "Les paiements d’emprunts estimés ne sont pas inclus."
            : "Estimated loan payments are not included."}
        </p>
      )}
      {!!report.warnings.size && (
        <p role="alert" className="text-sm text-warning">
          {forecast
            ? fr ? "Prévisions incomplètes. Vérifiez les échéanciers : " : "Incomplete forecast. Check schedules: "
            : fr ? "Encaissements non répartis. Vérifiez les parts des unités : " : "Unassigned receipts. Check unit shares: "}
          {data.leases
            .filter((l) => report.warnings.has(l.id))
            .map((l) => (
              <Link className="underline mr-2" key={l.id} to={"/leases/" + l.id}>
                {l.leaseReference}
              </Link>
            ))}
        </p>
      )}
      {!list.length && <p>{fr ? "Aucun mouvement prévu." : "No projected transactions."}</p>}
      {list.map(([cur, rows]) => {
        const total = rows.some(r => r.net === null) || (forecast && report.warnings.size > 0)
          ? null : rows.reduce((n, r) => n + (r.net ?? 0), 0);
        const unassigned = rows.reduce((sum, row) => sum + (row.unassignedIncome ?? 0), 0);
        return (
          <section className="rounded-lg border bg-card p-4 min-w-0 space-y-3" key={cur}>
            <div className="flex flex-wrap gap-2 justify-between font-semibold">
              <span>
                {cur} · {fr ? "Solde sur la période" : "Period net"}
              </span>
              <strong className={total !== null && total < 0 ? "text-destructive" : ""}>
                {total === null ? (fr ? "Incomplet" : "Incomplete") : money(total, cur)}
              </strong>
            </div>
            {unassigned !== 0 && (
              <p className="text-sm text-muted-foreground">
                {fr ? "Dont encaissements non répartis entre les unités : " : "Includes receipts not assigned to units: "}
                {money(unassigned, cur)}
              </p>
            )}
            <ResponsiveContainer width="100%" height={172}>
              <BarChart data={rows}>
                <XAxis dataKey="month" tickFormatter={monthName} fontSize={11} minTickGap={20} />
                <Tooltip
                  labelFormatter={(s) => monthName(String(s))}
                  formatter={(v) => money(Number(v), cur)}
                />
                <ReferenceLine y={0} stroke="hsl(var(--border))" />
                <Bar dataKey="net" name={headers[5]} maxBarSize={42} isAnimationActive={false}>
                  {rows.map((r) => (
                    <Cell
                      key={r.month}
                      fill={r.net !== null && r.net < 0 ? "hsl(var(--destructive))" : "hsl(var(--primary))"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <Table>
              <TableHeader>
                <TableRow>
                  {headers
                    .filter((_, i) => i !== 1)
                    .map((label, i) => (
                      <TableHead className={i ? "text-right" : ""} key={label}>
                        {label}
                      </TableHead>
                    ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.month}>
                    <TableCell className="whitespace-nowrap">{monthName(r.month)}</TableCell>
                    {moneyRow(r).map((v, i) => (
                      <TableCell
                        className={
                          "whitespace-nowrap text-right tabular-nums " +
                          (i === 3 ? "font-semibold " : "") +
                          (v !== null && v < 0 ? "text-destructive" : "")
                        }
                        key={i}
                      >
                        {v === null ? (fr ? "Indisponible" : "Unavailable") : money(v, cur)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        );
      })}
    </section>
  );
}
