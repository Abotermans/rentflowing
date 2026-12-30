import { DateInput } from "@/components/shared/DateInput";
import { useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent, FormDialogFooter } from "@/components/shared/FormDialog";
import { FormField } from "@/components/shared/FormField";
import { loanSaveMessage, saveFailure } from "@/lib/saveFailure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LoanStore } from "@/hooks/use-loans";
import { balanceOn, cents, money, type Loan } from "@/lib/loans/ledger";
import { validDay } from "@/lib/loans/schedule";

export function TrackingDialog({
  loan,
  store,
  onClose,
}: {
  loan: Loan;
  store: LoanStore;
  onClose: () => void;
}) {
  const fr = useSettings().locale === "fr";
  const [date, setDate] = useState(store.today);
  const [value, setValue] = useState("");
  const [busy, working] = useState(false);
  const [failed, fail] = useState("");
  const valid = validDay(date) && date >= loan.terms.balanceDate && date <= store.today;
  const amount = valid
    ? (balanceOn(loan, new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10)) ??
      loan.terms.opening)
    : 0;
  const mismatch = cents(value) !== amount;
  async function save() {
    working(true);
    fail("");
    try {
      await store.change(loan, { kind: "tracking", amount, date });
      onClose();
    } catch (e) {
      working(false);
      fail(loanSaveMessage(saveFailure(e), fr));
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
          <DialogTitle>{fr ? "Suivre les paiements réels" : "Track actual payments"}</DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          {fr
            ? "Les échéances antérieures resteront estimées. À partir de cette date, seuls les paiements saisis réduiront le solde. Ce choix est définitif."
            : "Earlier entries stay estimated. From this date only recorded payments reduce the balance. This change is permanent."}
        </p>
        <FormField
          required
          label={fr ? "Début du suivi" : "Start tracking on"}
          error={!valid ? (fr ? "Date incorrecte" : "Invalid date") : undefined}
        >
          <DateInput
            min={loan.terms.balanceDate}
            max={store.today}
            value={date}
            onChange={(next) => {
              setDate(next);
              setValue("");
            }}
          />
        </FormField>
        {valid && (
          <>
            <p>
              {fr
                ? "Solde prévu avant les débits du jour : "
                : "Estimated balance before that day’s payments: "}
              {money(amount, loan.currency)}
            </p>
            <FormField
              required
              label={fr ? "Solde du relevé bancaire" : "Opening balance on bank statement"}
              error={
                value && mismatch
                  ? fr
                    ? "Le solde diffère de l’échéancier. Vérifiez la date et les montants."
                    : "Balance differs from the schedule. Check the date and amounts."
                  : undefined
              }
            >
              <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
            </FormField>
          </>
        )}
        {failed && <p role="alert" className="text-destructive">{failed}</p>}
        <FormDialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {fr ? "Annuler" : "Cancel"}
          </Button>
          <Button disabled={!valid || busy || mismatch} onClick={save}>
            {fr ? "Confirmer" : "Confirm"}
          </Button>
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>
  );
}
