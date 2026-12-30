import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { loanSaveMessage, saveFailure } from "@/lib/saveFailure";
import { useSettings } from "@/context/SettingsContext";
import { useAppData } from "@/context/AppContext";
import { Dialog, DialogTitle, DialogHeader } from "@/components/ui/dialog";
import { FormDialogContent, FormDialogFooter } from "@/components/shared/FormDialog";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { LoanStore } from "@/hooks/use-loans";
import { type Loan, cents, money } from "@/lib/loans/ledger";
import { latestAllocation, type LoanChange, revise } from "@/lib/loans/changes";
import { sharesAt } from "@/lib/loans/report";
import { totalPayment } from "@/lib/loans/schedule";
import { manualRows, toManual } from "@/lib/loans/manual";
import { formatDate } from "@/lib/formatters";
import { AssetPicker } from "./AssetPicker";
import { type Selection, previewShares } from "./selection";
import { ManualRows } from "./ManualRows";

export function LoanChangeDialog({
  loan,
  store,
  onClose,
}: {
  loan: Loan;
  store: LoanStore;
  onClose: () => void;
}) {
  const fr = useSettings().locale === "fr";
  const { properties, units } = useAppData();
  const choices = fr
    ? {
        rate: "Modifier le taux",
        allocation: "Changer les biens ou la répartition",
        prepayment: "Remboursement anticipé partiel",
        extension: "Prolonger",
        holiday: "Reporter le capital",
        fees: "Modifier assurance et frais",
        drawdown: "Déblocage de fonds",
        manual: "Échéancier de la banque",
        payoff: "Solder",
        refinance: "Solder pour refinancer",
      }
    : {
        rate: "Change rate",
        allocation: "Change assets or shares",
        prepayment: "Extra principal payment",
        extension: "Extend term",
        holiday: "Defer principal",
        fees: "Change insurance and fees",
        drawdown: "Draw additional funds",
        manual: "Bank schedule",
        payoff: "Pay off",
        refinance: "Pay off to refinance",
      };
  const [kind, pick] = useState<LoanChange["kind"]>(loan.terms.method === "manual" ? "manual" : "rate");
  const lastProtected = loan.payments.reduce((date, p) => (p.due_date > date ? p.due_date : date), "");
  const eligible = loan.schedule.filter(
    (r) =>
      r.dueDate >= store.today &&
      r.dueDate > lastProtected &&
      !loan.history.some(
        (h) => h.date > r.dueDate && !["draft", "payment", "allocation", "reversal"].includes(h.kind),
      ),
  );
  const [when, dateChange] = useState(eligible[0]?.dueDate ?? "");
  const allocation = kind === "allocation";
  const closing = kind === "payoff" || kind === "refinance";
  const boundary = latestAllocation(loan);
  const dates = eligible.filter((d) => !allocation || boundary < d.dueDate);
  const firstClosing = closing && dates.find((d) => d.dueDate >= boundary)?.dueDate;
  const date = dates.find((d) => d.dueDate === when)?.dueDate ?? dates[0]?.dueDate ?? "";
  const [input, update] = useState({
    rate: loan.terms.annualRate.toLocaleString(fr ? "fr-BE" : "en-GB", {
      maximumFractionDigits: 6,
      useGrouping: false,
    }),
    amount: "",
    periods: "1",
    insurance: String(loan.terms.insurance / 100).replace(".", fr ? "," : "."),
    fees: String(loan.terms.fees / 100).replace(".", fr ? "," : "."),
  });
  const [manual, setManual] = useState<string>();
  function chooseDate(value: string) {
    dateChange(value);
    setManual(undefined);
  }
  const [selection, select] = useState<Selection>({
    assets: sharesAt(loan, loan.terms.maturity),
    method: "frozen",
    values: {},
  });
  const [reviewed, review] = useState<{ revision: number; change: LoanChange } | null>(null);
  const check = reviewed !== null && reviewed.revision === loan.revision && reviewed.change.date === date;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const old = loan.schedule.filter((d) => d.dueDate >= date);
  const opening = old.reduce((sum, d) => sum + d.principal, 0);
  const split = previewShares(
    selection,
    { properties, units, opening, portfolioId: loan.portfolio_id, currency: loan.currency },
    fr,
  );
  let change: LoanChange | undefined;
  let conflict = "";
  const fmt = (n: number) => money(n, loan.currency);
  const bank = manual ?? toManual(old);
  if (loan.revisionBlocked) {
    conflict = "revisionBlocked";
  } else if (date) {
    try {
      if (allocation) {
        if (!split.error) change = { kind, date, shares: split.shares };
      } else
        change = revise(loan, {
          kind,
          date,
          rate:
            kind === "rate"
              ? /^\d+([.,]\d{1,6})?$/.test(input.rate)
                ? Number(input.rate.replace(",", "."))
                : NaN
              : undefined,
          fees: kind === "fees" ? cents(input.fees) : undefined,
          insurance: kind === "fees" ? cents(input.insurance) : undefined,
          amount: kind === "drawdown" || kind === "prepayment" ? cents(input.amount) : undefined,
          periods: kind === "extension" || kind === "holiday" ? Number(input.periods) : undefined,
          manual: kind === "manual" ? manualRows(bank) : undefined,
        });
    } catch (e) {
      if (e instanceof Error) conflict = e.message;
    }
  }
  const unchanged = change?.kind === "rate" && change.rate === loan.terms.annualRate;
  const next = change && "schedule" in change ? change.schedule : undefined;
  function field(key: keyof typeof input, label: string) {
    return (
      <FormField required label={label}>
        <Input
          inputMode="decimal"
          value={input[key]}
          onChange={(e) => update({ ...input, [key]: e.target.value })}
        />
      </FormField>
    );
  }
  async function submit() {
    if (!change) return;
    if (!check) {
      review({ revision: loan.revision, change });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await store.change(loan, reviewed.change);
      onClose();
    } catch (e) {
      setError(loanSaveMessage(saveFailure(e), fr));
      setBusy(false);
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
            {check ? (fr ? "Confirmer la modification" : "Confirm change") : loan.label}
          </DialogTitle>
        </DialogHeader>
        {check ? (
          <p className="font-medium">
            {choices[kind]} · {formatDate(date)}
          </p>
        ) : (
          <>
            <label className="text-sm">
              {fr ? "Modification" : "Change"}
              <Select
                value={kind}
                onValueChange={(value) => {
                  pick(value as LoanChange["kind"]);
                  setError("");
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(choices)
                    .filter(
                      ([k]) =>
                        loan.terms.method !== "manual" ||
                        ["allocation", "manual", "fees", "payoff", "refinance"].includes(k),
                    )
                    .map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </label>
            {!!dates.length && (
              <label className="text-sm">
                {fr ? "À partir de l’échéance du" : "Starting with payment due"}
                <Select value={date} onValueChange={chooseDate}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {dates.map((r) => (
                      <SelectItem key={r.dueDate} value={r.dueDate} disabled={closing && r.dueDate < boundary}>
                        {formatDate(r.dueDate)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
          </>
        )}
        {!date ? (
          <p>{fr ? "Aucune échéance future modifiable." : "No eligible future instalments."}</p>
        ) : (
          <>
            {!check && (
              <>
                {kind === "rate" && field("rate", fr ? "Nouveau taux annuel (%)" : "New annual rate (%)")}
                {kind === "fees" && (
                  <>
                    {field("insurance", fr ? "Assurance" : "Insurance")}
                    {field("fees", fr ? "Frais" : "Fees")}
                  </>
                )}
                {(kind === "drawdown" || kind === "prepayment") &&
                  field(
                    "amount",
                    (fr ? "Montant supplémentaire" : "Additional amount") + " (" + loan.currency + ")",
                  )}
                {(kind === "holiday" || kind === "extension") &&
                  field("periods", fr ? "Nombre d’échéances" : "Number of instalments")}
                {kind === "manual" && <ManualRows value={bank} update={setManual} />}
                {allocation && (
                  <AssetPicker
                    valuations={store.values}
                    selection={selection}
                    select={select}
                    split={split}
                    currency={loan.currency}
                    opening={opening}
                    payment={old[0]}
                    attempted
                  />
                )}
              </>
            )}
            {kind === "holiday" && (
              <p>
                {fr
                  ? "Les intérêts et frais restent dus. La durée est prolongée."
                  : "Interest and fees remain due. The loan term is extended."}
              </p>
            )}
            {kind === "drawdown" && (
              <p>
                {fr
                  ? "Les intérêts sont recalculés à partir de l’échéance suivante."
                  : "Interest changes from the following instalment."}
              </p>
            )}
            {kind === "refinance" && (
              <p>{fr ? "Ajoutez le nouveau prêt séparément." : "Add the replacement loan separately."}</p>
            )}
            {unchanged && (
              <p className="text-sm text-muted-foreground">
                {fr
                  ? "Saisissez un taux différent du taux actuel."
                  : "Enter a rate different from the current rate."}
              </p>
            )}
            {next && !unchanged && (
              <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
                {[
                  [fr ? "Échéance" : "Payment", fmt(totalPayment(old[0])), fmt(totalPayment(next[0]))],
                  [
                    fr ? "Intérêts restants" : "Remaining interest",
                    fmt(old.reduce((s, d) => s + d.interest, 0)),
                    fmt(next.reduce((s, d) => s + d.interest, 0)),
                  ],
                  [
                    fr ? "Total restant" : "Remaining total",
                    fmt(old.reduce((s, d) => s + totalPayment(d), 0)),
                    fmt(next.reduce((s, d) => s + totalPayment(d), 0)),
                  ],
                  [
                    fr ? "Fin" : "Maturity",
                    formatDate(old.at(-1)!.dueDate),
                    formatDate(next.at(-1)!.dueDate),
                  ],
                ].map(([label, a, b]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-1">
                    <span>{label}</span>
                    <strong>
                      {a} → {b}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            {check && allocation && (
              <AssetPicker
                valuations={store.values}
                selection={selection}
                select={select}
                split={split}
                currency={loan.currency}
                opening={opening}
                payment={old[0]}
                attempted={false}
                review
              />
            )}
            {conflict === "revisionBlocked" ? (
              <p role="alert" className="text-destructive">
                {fr
                  ? "Échéancier à vérifier auprès de la banque avant toute modification."
                  : "Check the saved schedule against the bank before making changes."}
              </p>
            ) : conflict === "fixedInstalment" ? (
              <p role="alert" className="text-destructive">
                {fr
                  ? "Cet emprunt prévoit un montant fixe. Utilisez l’échéancier de la banque pour le modifier."
                  : "This loan has a fixed payment amount. Use Bank schedule to change it."}
              </p>
            ) : conflict === "futureAllocation" ? (
              <div className="space-y-2 text-sm">
                <p role="alert" className="text-destructive">
                  {fr
                    ? `Une répartition prend effet le ${formatDate(boundary)}. Le prêt doit se terminer à cette date ou après.`
                    : `An allocation takes effect on ${formatDate(boundary)}. The loan must end on or after that date.`}
                </p>
                {firstClosing && (
                  <Button type="button" variant="outline" onClick={() => chooseDate(firstClosing)}>
                    {(fr ? "Choisir le " : "Use ") + formatDate(firstClosing)}
                  </Button>
                )}
              </div>
            ) : conflict === "principalCommitment" ? (
              <p role="alert" className="text-sm text-destructive">
                {fr
                  ? "Un remboursement anticipé est déjà prévu à cette date. Choisissez une échéance ultérieure."
                  : "An extra principal payment is already scheduled on this date. Choose a later instalment."}
              </p>
            ) : !change && !allocation && (
              <p role="alert" className="text-sm text-destructive">
                {fr
                  ? "Vérifiez les montants et les dates. Pour solder, choisissez « Solder »."
                  : "Check dates and amounts. To clear the full balance, choose Pay off."}
              </p>
            )}
            {check && (
              <p className="text-sm">
                {fr
                  ? "L’historique est conservé. Cette modification ne crée aucun paiement bancaire."
                  : "Past entries are preserved. This change does not record a bank payment."}
              </p>
            )}
          </>
        )}
        {reviewed && !check && (
          <p role="alert" className="text-destructive">
            {fr
              ? "La date ou l’emprunt a changé. Vérifiez à nouveau la modification."
              : "The date or loan changed. Review the change again."}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <FormDialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => (check ? review(null) : onClose())}>
            {check ? (fr ? "Retour" : "Back") : fr ? "Annuler" : "Cancel"}
          </Button>
          <Button disabled={!change || busy || unchanged} onClick={submit}>
            {check ? (fr ? "Confirmer" : "Confirm") : fr ? "Vérifier" : "Review"}
          </Button>
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>
  );
}
