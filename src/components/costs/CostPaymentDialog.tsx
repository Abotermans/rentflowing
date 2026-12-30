import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { usePortfolio } from "@/context/PortfolioContext";
import { useCostPayments } from "@/hooks/use-cost-payments";
import { useIntegrityState } from "@/hooks/use-integrity-state";
import { useBusinessNow } from "@/hooks/use-business-now";
import { calendarDateISO } from "@/lib/calendarToday";
import { costAmount, costOccurrences, type CostPayment } from "@/lib/loans/cash";
import { money } from "@/lib/loans/ledger";
import { validDay } from "@/lib/loans/schedule";
import { supabase } from "@/integrations/supabase/client";
import { formatDate } from "@/lib/formatters";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent, FormDialogFooter } from "@/components/shared/FormDialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/shared/DateInput";
import { FormField } from "@/components/shared/FormField";

export function CostPaymentDialog({ entryId, onClose }: { entryId: string; onClose: () => void }) {
  const portfolio = usePortfolio().currentPortfolio?.id;
  const today = calendarDateISO(useBusinessNow(), "Europe/Brussels");
  const state = useIntegrityState();
  const entry = state.costEntries.find((c) => c.id === entryId);
  const { payments, reload } = useCostPayments(portfolio);
  const [date, setDate] = useState(today);
  const [due, select] = useState("");
  const [reverse, ask] = useState<CostPayment>();
  const [busy, working] = useState(false);
  const [failed, fail] = useState(false);
  const { locale, t } = useSettings();
  const fr = locale === "fr";
  if (!entry || !portfolio) return null;
  const amount = costAmount(entry, state);
  // Null is an unverified legacy split. Undefined is a pre-migration client snapshot.
  const unverified = !entry.unitId && entry.ownerBasis === null;
  const history = payments?.filter((p) => p.cost_entry_id === entry.id) ?? [];
  const occurrences = costOccurrences(
    entry,
    entry.startDate,
    today > entry.startDate ? today : entry.startDate,
  )
    .filter((d) => !history.some((p) => !p.reversed_on && p.due_on === d))
    .reverse();
  const selected = occurrences.includes(due) ? due : occurrences[0];
  const valid = validDay(date) && date <= today;
  async function save() {
    if (!portfolio || !entry || busy || (!reverse && (unverified || !selected || !valid || amount <= 0))) return;
    working(true);
    fail(false);
    try {
      const id = reverse?.id ?? crypto.randomUUID();
      const { data, error } = await supabase.rpc("post_cost_payment", {
        p_portfolio: portfolio,
        p_id: id,
        p_due: reverse?.due_on ?? selected,
        p_entry: entry.id,
        p_amount: reverse?.amount ?? amount,
        p_date: reverse ? today : date,
        p_reverse: !!reverse,
      });
      if (error || data !== id) throw Error();
      ask(undefined);
      select("");
      reload();
    } catch {
      fail(true);
    } finally {
      working(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <FormDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {entry.label} · {fr ? "Décaissements" : "Cost payments"}
          </DialogTitle>
        </DialogHeader>
        {payments === null ? (
          <p role="alert">
            {fr ? "Paiements indisponibles" : "Payments unavailable"}{" "}
            <Button onClick={reload}>{fr ? "Réessayer" : "Retry"}</Button>
          </p>
        ) : !payments ? (
          <p role="status">{fr ? "Chargement…" : "Loading…"}</p>
        ) : reverse ? (
          <p>
            {fr ? "Annuler ce paiement à la date du jour ?" : "Reverse this payment today?"}{" "}
            {formatDate(reverse.paid_on)} · {money(reverse.amount, reverse.currency)}
          </p>
        ) : (
          <>
            {unverified && (
              <p role="alert" className="text-destructive">
                {t("costs.unverifiedSplit")}
              </p>
            )}
            {!unverified && selected && amount > 0 && (
              <>
                <label className="text-sm font-medium">
                  {fr ? "Échéance de la charge" : "Cost occurrence"}
                  <Select value={selected} onValueChange={(value) => select(value)}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {occurrences.map((d) => (
                        <SelectItem key={d} value={d}>
                          {formatDate(d)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <FormField
                  required
                  label={fr ? "Date du débit" : "Payment date"}
                  error={valid ? undefined : fr ? "Vérifiez la date" : "Check payment date"}
                >
                  <DateInput max={today} value={date} onChange={setDate} />
                </FormField>
                <p>
                  {fr ? "Montant payé (part détenue) : " : "Paid amount (owned share): "}
                  <strong>{money(amount, entry.currencyCode)}</strong>
                </p>
              </>
            )}
            {!unverified && !amount && (
              <p>
                {fr ? "Aucun montant à payer pour la part détenue." : "No amount due for the owned share."}
              </p>
            )}
            {history.map((p) => (
              <div
                className="flex items-center flex-wrap justify-between border-t pt-2 gap-2 text-sm"
                key={p.id}
              >
                <span>
                  {formatDate(p.paid_on)} · {money(p.amount, p.currency)}{" "}
                  <span className="block text-xs text-muted-foreground">
                    {fr ? "Échéance" : "Due"} {formatDate(p.due_on)}
                  </span>
                </span>
                {p.reversed_on ? (
                  <span>
                    {fr ? "Annulé le " : "Reversed "}
                    {formatDate(p.reversed_on)}
                  </span>
                ) : (
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => ask(p)}>
                    {fr ? "Annuler le paiement" : "Reverse"}
                  </Button>
                )}
              </div>
            ))}
          </>
        )}
        {failed && (
          <p role="alert" className="text-destructive">
            {fr
              ? "Échec. Rechargez la charge avant de réessayer."
              : "Save failed. Reload the cost before trying again."}
          </p>
        )}
        <FormDialogFooter>
          <Button disabled={busy} variant="outline" onClick={() => (reverse ? ask(undefined) : onClose())}>
            {reverse ? (fr ? "Retour" : "Back") : fr ? "Fermer" : "Close"}
          </Button>
          {!!payments && (reverse || (!unverified && selected && amount > 0)) && (
            <Button disabled={busy || (!reverse && !valid)} onClick={save}>
              {reverse ? (fr ? "Confirmer" : "Confirm") : fr ? "Enregistrer le paiement" : "Record payment"}
            </Button>
          )}
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>
  );
}
