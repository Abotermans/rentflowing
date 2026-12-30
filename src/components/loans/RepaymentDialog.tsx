import { DateInput } from "@/components/shared/DateInput";
import { useMemo, useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent, FormDialogFooter } from "@/components/shared/FormDialog";
import { FormField } from "@/components/shared/FormField";
import { loanSaveMessage, saveFailure } from "@/lib/saveFailure";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { type LoanStore } from "@/hooks/use-loans";
import { type Due, type Loan, cents, money, repaymentLimits } from "@/lib/loans/ledger";
import { parts } from "@/lib/loans/report";
import { formatDate } from "@/lib/formatters";
import { totalPayment, validDay } from "@/lib/loans/schedule";

export function RepaymentDialog({
  store,
  loan,
  dues,
  onClose,
}: {
  store: LoanStore;
  loan: Loan;
  dues: Due[];
  onClose: () => void;
}) {
  const fr = useSettings().locale === "fr";
  const [day, setDay] = useState(store.today);
  const [values, set] = useState(() => parts.map((k) => String(dues[0][k] / 100)));
  const [busy, working] = useState(false);
  const [error, setError] = useState("");
  const earliest = loan.history.reduce(
    (start, event) =>
      event.kind === "drawdown" && event.date > start && dues.some((d) => d.dueDate >= event.date)
        ? event.date
        : start,
    loan.terms.trackingStart ?? loan.terms.balanceDate,
  );
  const valid = validDay(day) && day >= earliest && day <= store.today;
  const limits = useMemo(() => (valid ? repaymentLimits(loan, day) : null), [loan, day, valid]);
  const maximum = limits?.get(dues[0].dueDate) ?? dues[0];
  const amounts = values.map((v) => (v.trim() ? cents(v) : 0));
  const invalid = amounts.map((v, i) => !Number.isFinite(v) || v > maximum[parts[i]]);
  const conflict = dues.length > 1 && dues.some((due) => {
    const limit = limits?.get(due.dueDate);
    return limit && parts.some((key) => due[key] > limit[key]);
  });
  const lines = dues.map((d) => ({ ...d, id: crypto.randomUUID() }));
  if (lines.length === 1)
    parts.forEach((k, i) => {
      lines[0][k] = amounts[i];
    });
  const total = invalid.some(Boolean) ? 0 : lines.reduce((sum, d) => sum + totalPayment(d), 0);
  const fmt = (n: number) => money(n, loan.currency);
  const labels = fr
    ? ["Capital", "Intérêts", "Assurance", "Frais"]
    : ["Principal", "Interest", "Insurance", "Fees"];
  async function submit() {
    working(true);
    setError("");
    try {
      await store.record(loan, day, lines);
      onClose();
    } catch (e) {
      setError(loanSaveMessage(saveFailure(e), fr));
      working(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <FormDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{fr ? "Enregistrer un remboursement" : "Record repayment"}</DialogTitle>
        </DialogHeader>
        <FormField
          required
          label={fr ? "Date du débit" : "Payment date"}
          error={
            !valid
              ? fr
                ? "Premier paiement possible le " + formatDate(earliest) + ". Aucun paiement futur."
                : "Earliest payment: " + formatDate(earliest) + ". Future payments are not allowed."
              : undefined
          }
        >
          <DateInput min={earliest} max={store.today} value={day} onChange={setDay} />
        </FormField>
        {dues.map((d) => (
          <div key={d.dueDate} className="flex justify-between text-sm">
            <span>
              {fr ? "Échéance du " : "Due "}
              {formatDate(d.dueDate)}
            </span>
            <strong>{fmt(totalPayment(d))}</strong>
          </div>
        ))}
        {lines.length === 1 && (
          <>
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Pour un paiement partiel, indiquez les montants réellement débités."
                : "For a partial payment, enter the amounts actually debited."}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {parts.map((k, i) => (
                <FormField
                  key={k}
                  label={labels[i]}
                  error={invalid[i] ? (fr ? "Maximum : " : "Maximum: ") + fmt(maximum[k]) : undefined}
                >
                  <Input
                    inputMode="decimal"
                    value={values[i]}
                    onChange={(e) => set(values.map((v, j) => (j === i ? e.target.value : v)))}
                  />
                </FormField>
              ))}
            </div>
          </>
        )}
        {conflict && (
          <p role="alert" className="text-destructive">
            {fr
              ? "Un autre paiement couvre déjà une partie de ces échéances à cette date ou plus tard."
              : "Another payment covers part of these instalments on this date or later."}
          </p>
        )}
        <strong>
          {fr ? "Total débité : " : "Total paid: "}
          {fmt(total)}
        </strong>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <FormDialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {fr ? "Annuler" : "Cancel"}
          </Button>
          <Button disabled={!valid || !total || conflict || busy} onClick={submit}>
            {fr ? "Enregistrer" : "Record payment"}
          </Button>
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>
  );
}
