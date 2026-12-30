import { LoanSection } from "./LoanSection";
import { LoanDocuments } from "./LoanDocuments";
import { useState } from "react";
import { loanSaveMessage, saveFailure } from "@/lib/saveFailure";
import { Link, useNavigate } from "react-router-dom";
import { AreaChart, Area, Tooltip, ResponsiveContainer, XAxis } from "recharts";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { StatusPill } from "@/components/shared/StatusBadge";
import type { LoanStore } from "@/hooks/use-loans";
import { TrackingDialog } from "./TrackingDialog";
import {
  scheduledThrough,
  type Loan,
  type Payment,
  currentRate,
  awaitsPayoffConfirmation,
  balanceOn,
  money,
  nextDue,
  remainingPayments,
} from "@/lib/loans/ledger";
import { allocatedBalances, parts, sharesAt } from "@/lib/loans/report";
import { assetKey, distribute } from "@/lib/loans/allocation";
import { totalPayment } from "@/lib/loans/schedule";
import { formatDate } from "@/lib/formatters";
import { openingAt } from "@/lib/loans/changes";
import { LoanChangeDialog } from "./LoanChangeDialog";
import { LoanDialog } from "./LoanDialog";
import { RepaymentDialog } from "./RepaymentDialog";

export function LoanDetail({ store, loan: l }: { store: LoanStore; loan: Loan }) {
  const fr = useSettings().locale === "fr";
  const { properties, units } = useAppData();
  const navigate = useNavigate();
  const { today, writable } = store;
  const [tracking, setTracking] = useState(false);
  const [changing, setChanging] = useState(false);
  const [edit, setEdit] = useState(false);
  const [action, ask] = useState<"delete" | "cancelled" | "close" | Payment>();
  const [busy, working] = useState(false);
  const [failed, fail] = useState("");
  const [full, show] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [record, open] = useState(false);
  const fmt = (n: number) => money(n, l.currency);
  const est = l.tracking === "scheduled";
  const matured = awaitsPayoffConfirmation(l, today);
  const draft = l.status === "draft";
  const canPay = writable && !est && l.status === "active" && l.terms.balanceDate <= today;
  const balance = balanceOn(l, today);
  const next = nextDue(l, today);
  const shares = sharesAt(l, today < l.terms.balanceDate ? l.terms.balanceDate : today);
  const weights = distribute(10000, shares);
  const amounts = balance === null || shares.length === 1
    ? distribute(balance ?? l.terms.opening, shares)
    : allocatedBalances(l, today);
  const due = remainingPayments(l, today);
  const start = Math.max(
    0,
    (next ? l.schedule.findIndex((row) => row.dueDate === next.dueDate) : l.schedule.length) - 2,
  );
  const visible = full ? l.schedule : l.schedule.slice(start, start + 6);
  const opening = openingAt(l, today);
  let paidPrincipal = 0;
  const chart = [
    { date: l.terms.balanceDate, value: l.terms.opening },
    ...l.schedule.map((row) => ({
      date: row.dueDate,
      value: openingAt(l, row.dueDate) - (paidPrincipal += row.principal),
    })),
  ];
  const events: Record<string, string> = fr
    ? {
        draft: "Brouillon",
        active: "Actif",
        cancelled: "Annulé",
        repaid: "Remboursé",
        close: "Remboursement confirmé",
        payment: "Remboursement",
        rate: "Nouveau taux",
        extension: "Prolongation",
        prepayment: "Remboursement anticipé",
        holiday: "Report de capital",
        fees: "Frais et assurance",
        payoff: "Solde anticipé",
        refinance: "Refinancement",
        allocation: "Répartition",
        drawdown: "Déblocage",
        manual: "Échéancier bancaire",
        tracking: "Suivi des paiements",
        reversal: "Remboursement annulé",
      }
    : {
        draft: "Draft",
        active: "Active",
        cancelled: "Cancelled",
        repaid: "Repaid",
        close: "Payoff confirmed",
        payment: "Repayment",
        rate: "New rate",
        extension: "Term extended",
        prepayment: "Extra payment",
        holiday: "Principal deferral",
        fees: "Insurance and fees",
        payoff: "Payoff",
        refinance: "Refinancing",
        allocation: "Reallocation",
        drawdown: "Drawdown",
        manual: "Bank schedule",
        tracking: "Payment tracking",
        reversal: "Reversed",
      };
  const confirm =
    action === "close"
      ? fr
        ? "Confirmer le remboursement intégral ?"
        : "Confirm the loan has been repaid in full?"
      : action === "delete"
        ? fr
          ? "Supprimer définitivement ce brouillon ?"
          : "Permanently delete this draft?"
        : action === "cancelled"
          ? fr
            ? "Annuler ce brouillon ?"
            : "Cancel this draft?"
          : fr
            ? "Annuler le remboursement ?"
            : "Reverse this payment?";
  async function commit() {
    if (!action) return;
    working(true);
    fail("");
    try {
      if (action === "close") {
        await store.change(l, { kind: "close", date: l.terms.maturity });
      } else if (typeof action === "string") {
        await store.save(l.id, l.revision, { status: action });
        if (action === "delete") navigate("/loans", { replace: true });
      } else await store.record(l, today, [{ id: action.id }], true);
      ask(undefined);
    } catch (e) {
      fail(loanSaveMessage(saveFailure(e), fr));
    } finally {
      working(false);
    }
  }
  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <Link className="text-sm hover:text-primary" to="/loans">
        {fr ? "Tous les emprunts" : "All loans"}
      </Link>
      <div className="flex flex-wrap gap-3 items-center">
        <div className="mr-auto">
          <h1 className="page-title">{l.label}</h1>
          <p className="text-sm text-muted-foreground">
            {l.lender} · {l.reference} ·{" "}
            {currentRate(l, today).toLocaleString(fr ? "fr-BE" : "en-GB", { maximumFractionDigits: 6 })}%{" "}
            {l.terms.variable ? (fr ? "variable" : "variable") : fr ? "fixe" : "fixed"}
          </p>
        </div>
        <StatusPill tone={matured ? "warning" : l.status === "active" ? "success" : "neutral"}>
          {matured ? (fr ? "Solde à confirmer" : "Payoff unconfirmed") : events[l.status]}
        </StatusPill>
        {writable && matured && (
          <Button onClick={() => ask("close")}>{fr ? "Confirmer le remboursement" : "Confirm payoff"}</Button>
        )}
        {draft && writable && (
          <>
            <Button size="sm" onClick={() => setEdit(true)}>
              {fr ? "Modifier ou activer" : "Edit or activate"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => ask("cancelled")}>
              {fr ? "Annuler l’emprunt" : "Cancel loan"}
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => ask("delete")}>
              {fr ? "Supprimer" : "Delete"}
            </Button>
          </>
        )}
        {writable && !l.revisionBlocked && l.status === "active" && today <= l.terms.maturity && (
          <Button variant="outline" onClick={() => setChanging(true)}>
            {fr ? "Modifier le financement" : "Change financing"}
          </Button>
        )}
        {writable && est && l.status === "active" && balance !== null && today <= l.terms.maturity && (
          <Button variant="outline" onClick={() => setTracking(true)}>
            {fr ? "Suivre les paiements réels" : "Track actual payments"}
          </Button>
        )}
        {canPay && next && (
          <Button
            onClick={() => {
              select([next.dueDate]);
              open(true);
            }}
          >
            {fr ? "Enregistrer un remboursement" : "Record repayment"}
          </Button>
        )}
      </div>
      {l.revisionBlocked && (
        <p role="alert" className="text-destructive">
          {fr
            ? "L’échéancier ne correspond pas aux modifications enregistrées. Modifications bloquées dans l’attente d’une vérification bancaire."
            : "The schedule conflicts with saved changes. Financing changes are blocked pending bank reconciliation."}
        </p>
      )}
      <section className="rounded-lg border bg-card p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            [
              balance === null
                ? fr
                  ? "Capital initial"
                  : "Opening balance"
                : est
                  ? fr
                    ? "Capital restant estimé"
                    : "Estimated outstanding"
                  : fr
                    ? "Capital restant dû"
                    : "Outstanding",
              fmt(balance ?? l.terms.opening),
            ],
            [
              next
                ? (next.dueDate < today ? (fr ? "En retard" : "Overdue") : fr ? "À payer" : "Next due") +
                  " · " +
                  formatDate(next.dueDate)
                : fr
                  ? "Début"
                  : "Start",
              next ? fmt(totalPayment(next)) : formatDate(l.terms.balanceDate),
            ],
            [fr ? "Dernière échéance" : "Maturity", formatDate(l.terms.maturity)],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="font-semibold text-lg">{value}</p>
            </div>
          ))}
        </div>
        {balance !== null && (
          <>
            <div
              role="progressbar"
              aria-label={fr ? "Capital remboursé" : "Principal repaid"}
              aria-valuemin={0}
              aria-valuemax={opening}
              aria-valuenow={opening - balance}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full bg-primary"
                style={{ width: (100 * (opening - balance)) / opening + "%" }}
              />
            </div>
            <p className="text-sm">
              <strong>
                {((opening - balance) / opening).toLocaleString(fr ? "fr-BE" : "en-GB", {
                  style: "percent",
                  maximumFractionDigits: 1,
                })}
              </strong>{" "}
              · {fmt(opening - balance)} / {fmt(opening)} ·{" "}
              {est
                ? fr
                  ? "Selon l’échéancier, sans vérification bancaire"
                  : "Based on schedule, not verified payments"
                : l.terms.trackingStart
                  ? (fr ? "Inclut le capital estimé avant le " : "Includes estimated principal before ") +
                    formatDate(l.terms.trackingStart)
                  : fr
                    ? "Capital remboursé enregistré"
                    : "Recorded principal repaid"}
            </p>
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                {fr ? "Évolution prévue du capital" : "Projected loan balance"}
              </summary>
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={chart}>
                  <XAxis dataKey="date" tickFormatter={(d) => formatDate(d)} minTickGap={55} fontSize={11} />
                  <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(d) => formatDate(d)} />
                  <Area
                    name={fr ? "Solde" : "Balance"}
                    dataKey="value"
                    type="stepAfter"
                    stroke="hsl(var(--primary))"
                    fill="hsl(var(--primary))"
                    fillOpacity={0.1}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </details>
          </>
        )}
        {!!l.schedule.length && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t pt-3 text-sm tabular-nums">
            <span>
              {fr ? "Intérêts prévus" : "Scheduled interest"} ·{" "}
              <strong>{fmt(l.schedule.reduce((s, d) => s + d.interest, 0))}</strong>
            </span>
            <span>
              {fr ? "Assurances et frais prévus" : "Scheduled insurance and fees"} ·{" "}
              <strong>{fmt(l.schedule.reduce((s, d) => s + d.fees + d.insurance, 0))}</strong>
            </span>
          </div>
        )}
        {l.terms.original != null && (
          <p className="text-sm">
            {fr ? "Montant initial" : "Original loan amount"} · {fmt(l.terms.original)}{" "}
            {l.terms.startDate && formatDate(l.terms.startDate)}
          </p>
        )}
        {l.terms.notes && <p className="text-sm whitespace-pre-wrap">{l.terms.notes}</p>}
      </section>
      <LoanSection defaultOpen title={fr ? "Biens et unités financés" : "Financed assets"}>
        {shares.map((s) => {
          const key = assetKey(s);
          const property = properties.find((p) => p.id === s.propertyId);
          return (
            <div key={key} className="mt-3 flex flex-wrap gap-3 border-t pt-3 text-sm">
              <Link
                className="mr-auto hover:text-primary"
                to={s.unitId ? "/units/" + s.unitId : "/properties/" + s.propertyId}
              >
                {property?.name} ·{" "}
                {s.unitId
                  ? units.find((u) => u.id === s.unitId)?.unitCode
                  : fr
                    ? "Bien entier"
                    : "Property only"}
              </Link>
              <span>{weights.get(key)! / 100}%</span>
              <strong>{fmt(amounts.get(key)!)}</strong>
            </div>
          );
        })}
      </LoanSection>
      {!!l.schedule.length && (
        <LoanSection defaultOpen title={fr ? "Échéancier" : "Repayment schedule"}>
          <div className="my-3 flex flex-wrap gap-2">
            {l.schedule.length > visible.length || full ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  show(!full);
                  select([]);
                }}
              >
                {full
                  ? fr
                    ? "Réduire"
                    : "Show less"
                  : (fr ? "Tout afficher" : "View all") + " (" + l.schedule.length + ")"}
              </Button>
            ) : null}
            {!!selected.length && (
              <Button size="sm" onClick={() => open(true)}>
                {fr ? "Enregistrer" : "Record"} ({selected.length})
              </Button>
            )}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                {(fr
                  ? ["Date", "Capital", "Intérêts", "Assurance", "Frais", "Total", "Statut"]
                  : ["Date", "Principal", "Interest", "Insurance", "Fees", "Total", "Status"]
                ).map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => {
                const date = row.dueDate;
                const unpaid = totalPayment(due.get(date)!);
                const partial = unpaid > 0 && unpaid < totalPayment(row);
                const estimated = scheduledThrough(l, date);
                const late = !estimated && unpaid > 0 && date < today;
                return (
                  <TableRow key={date}>
                    <TableCell className="whitespace-nowrap">
                      {canPay && !estimated && unpaid > 0 && (
                        <input
                          className="mr-2"
                          aria-label={formatDate(date)}
                          type="checkbox"
                          checked={selected.includes(date)}
                          onChange={(e) =>
                            select(
                              e.target.checked ? [...selected, date] : selected.filter((d) => d !== date),
                            )
                          }
                        />
                      )}
                      {formatDate(date)}
                    </TableCell>
                    {parts.map((k) => (
                      <TableCell className="whitespace-nowrap" key={k}>
                        {fmt(row[k])}
                      </TableCell>
                    ))}
                    <TableCell className="whitespace-nowrap font-medium">{fmt(totalPayment(row))}</TableCell>
                    <TableCell>
                      <StatusPill
                        tone={
                          estimated
                            ? "neutral"
                            : late
                              ? "danger"
                              : partial
                                ? "warning"
                                : !unpaid
                                  ? "success"
                                  : "info"
                        }
                      >
                        {estimated
                          ? fr
                            ? "Prévu"
                            : "Scheduled"
                          : !unpaid
                            ? fr
                              ? "Payé"
                              : "Paid"
                            : late
                              ? fr
                                ? "En retard"
                                : "Overdue"
                              : partial
                                ? fr
                                  ? "Partiel"
                                  : "Partial"
                                : fr
                                  ? "À payer"
                                  : "Due"}
                      </StatusPill>
                      {partial && (
                        <p className="text-xs">
                          {fr ? "Reste : " : "Left: "}
                          {fmt(unpaid)}
                        </p>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </LoanSection>
      )}
      {!!l.payments.length && (
        <LoanSection title={fr ? "Paiements enregistrés" : "Recorded repayments"}>
          {l.payments.map((p) => (
            <div className="flex flex-wrap gap-3 items-center py-2 text-sm" key={p.id}>
              <span>
                {formatDate(p.paid_on)} · {fr ? "Échéance" : "Due"} {formatDate(p.due_date)}
              </span>
              <strong>{fmt(totalPayment(p))}</strong>
              {p.reversed_on
                ? events.reversal + " · " + formatDate(p.reversed_on)
                : writable && (
                    <Button size="sm" variant="outline" onClick={() => ask(p)}>
                      {fr ? "Annuler ce paiement" : "Reverse"}
                    </Button>
                  )}
            </div>
          ))}
        </LoanSection>
      )}
      {(l.status === "active" || l.status === "repaid") && (
        <LoanDocuments key={l.id} loan={l} writable={writable} />
      )}
      <LoanSection title={fr ? "Historique" : "History"}>
        {l.history.map((h, i) => (
          <p key={i} className="mt-2 text-sm">
            {formatDate(h.created.slice(0, 10))} · {events[h.kind] ?? h.kind} · {formatDate(h.date)}{" "}
            {h.rate != null && " · " + h.rate + "%"} {h.amount != null && " · " + fmt(h.amount)}
          </p>
        ))}
      </LoanSection>
      {tracking && <TrackingDialog loan={l} store={store} onClose={() => setTracking(false)} />}
      {changing && <LoanChangeDialog loan={l} store={store} onClose={() => setChanging(false)} />}
      {edit && <LoanDialog loan={l} store={store} onClose={() => setEdit(false)} />}
      {record && (
        <RepaymentDialog
          loan={l}
          store={store}
          dues={selected.map((d) => due.get(d)!)}
          onClose={() => {
            open(false);
            select([]);
          }}
        />
      )}
      <AlertDialog
        open={!!action}
        onOpenChange={(v) => {
          if (!v && !busy) {
            ask(undefined);
            fail("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{confirm}</AlertDialogTitle>
          <AlertDialogDescription>
            {action === "close"
              ? fr
                ? "Vérifiez que la banque confirme un solde nul. L’emprunt sera clôturé sans créer de paiement."
                : "Check the bank confirms a zero balance. This closes the loan without recording any payments."
              : action && typeof action !== "string"
                ? fmt(totalPayment(action)) + " · " + formatDate(action.paid_on)
                : l.label + " · " + l.reference}
          </AlertDialogDescription>
          {failed && (
            <p className="text-destructive" role="alert">
              {failed}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{fr ? "Retour" : "Back"}</AlertDialogCancel>
            <Button disabled={busy} onClick={commit}>
              {fr ? "Confirmer" : "Confirm"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
