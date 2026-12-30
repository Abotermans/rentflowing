import { DateInput } from "@/components/shared/DateInput";
import { useState, useRef, useEffect } from "react";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent, FormDialogFooter } from "@/components/shared/FormDialog";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { loanSaveMessage, saveFailure, type SaveFailure } from "@/lib/saveFailure";
import { type LoanStore } from "@/hooks/use-loans";
import { type Agreement, type Loan, cents, money } from "@/lib/loans/ledger";
import {
  type LoanFrequency,
  type LoanMethod,
  buildSchedule,
  paymentDate,
  validDay,
} from "@/lib/loans/schedule";
import { formatDate } from "@/lib/formatters";
import { AssetPicker } from "./AssetPicker";
import { type Selection, previewShares } from "./selection";
import { manualRows, toManual } from "@/lib/loans/manual";
import { LoanSelect } from "./LoanSelect";
import { SelectItem } from "@/components/ui/select";
import { ManualRows } from "./ManualRows";

export function LoanDialog({
  store,
  loan,
  onClose,
  initial,
}: {
  store: LoanStore;
  loan?: Loan;
  onClose: () => void;
  initial?: Selection;
}) {
  const { properties, units } = useAppData();
  const fr = useSettings().locale === "fr";
  const navigate = useNavigate();
  const [id] = useState(() => loan?.id ?? crypto.randomUUID());
  const prev = loan?.terms;
  const [step, setStep] = useState(0);
  const steps = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = steps.current?.closest("[data-form-body]");
    if (body) body.scrollTop = 0;
  }, [step]);
  const [useEnd, setUseEnd] = useState(!!loan);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SaveFailure | null>(null);
  const stale = error === "stale";
  const [selection, select] = useState<Selection>(
    () =>
      initial ?? {
        assets: loan?.shares ?? [],
        method: loan ? "frozen" : "equal",
        values: {},
      },
  );
  const [form, set] = useState({
    label: loan?.label ?? "",
    lender: loan?.lender ?? "",
    reference: loan?.reference ?? "LN-" + id.slice(0, 6).toUpperCase(),
    currency:
      loan?.currency ??
      properties.find((p) => p.id === initial?.assets[0]?.propertyId)?.currencyCode ??
      store.portfolio!.default_currency,
    opening: prev ? String(prev.opening / 100) : "",
    rate: prev ? String(prev.annualRate) : "",
    imported: prev?.imported ?? false,
    balanceDate: prev?.balanceDate ?? store.today,
    first: prev?.anchorAtOpening ? "" : (prev?.firstDue ?? ""),
    end: prev?.maturity ?? "",
    years: "20",
    frequency: prev?.frequency ?? 1,
    method: prev?.method ?? "annuity",
    variable: prev?.variable ?? false,
    insurance: prev?.insurance ? String(prev.insurance / 100) : "",
    fees: prev?.fees ? String(prev.fees / 100) : "",
    override: prev?.paymentOverride ? String(prev.paymentOverride / 100) : "",
    notes: prev?.notes ?? "",
    tracking: loan?.tracking ?? "scheduled",
    manual: toManual(prev?.manual ?? []),
    original: prev?.original ? String(prev.original / 100) : "",
    startDate: prev?.startDate ?? "",
  });
  function update(patch: Partial<typeof form>) {
    set((current) => ({ ...current, ...patch }));
    if (!stale) setError(null);
  }
  const required = fr ? "Champ obligatoire" : "Required field";
  const invalid = fr ? "Montant non valide" : "Invalid amount";
  const errors: Record<string, string> = {};
  for (const key of ["label", "lender", "rate", "reference", "balanceDate", "opening"] as const) {
    if (!form[key].trim()) errors[key] = required;
  }
  if (
    store.loans.some((l) => l.id !== id && l.reference.toLowerCase() === form.reference.trim().toLowerCase())
  ) {
    errors.reference = fr ? "Référence déjà utilisée" : "Reference already in use";
  }
  const amount = cents(form.opening);
  if (!(amount > 0)) errors.opening ||= invalid;
  const rate = Number(form.rate.replace(",", "."));
  if (!/^\d+([.,]\d{1,6})?$/.test(form.rate) || rate > 100)
    errors.rate ||= fr ? "Taux de 0 à 100 %" : "Enter 0 to 100%";
  for (const key of ["insurance", "fees", "override"] as const) {
    if (form.method === "manual") continue;
    if (form[key] && !Number.isFinite(cents(form[key]))) errors[key] = invalid;
  }
  const dated = form.imported || useEnd;
  const years = Number(form.years);
  const start = form.balanceDate;
  if (!validDay(start) || (form.imported && start > store.today))
    errors.balanceDate ||= fr ? "Date non valide" : "Invalid date";
  const manual = form.method === "manual";
  let bankRows: Agreement["manual"];
  const manualError = fr
    ? "Vérifiez les dates et les montants. Le capital total doit correspondre au solde."
    : "Check the dates and amounts. Principal must add up to the opening balance.";
  if (manual) {
    try {
      bankRows = manualRows(form.manual);
    } catch {
      errors.manual = manualError;
    }
  }
  if (form.imported && form.original && !(cents(form.original) > 0)) errors.original = invalid;
  if (form.imported && form.startDate && (!validDay(form.startDate) || form.startDate > start))
    errors.startDate = fr ? "Après la date du solde" : "After the balance date";
  const first =
    bankRows?.[0]?.dueDate || form.first || (validDay(start) ? paymentDate(start, form.frequency) : "");
  if (!validDay(first) || first <= start)
    errors.first = fr ? "Après la date de départ" : "Must be after the opening date";
  if (!dated && (!Number.isInteger(years) || years < 1 || years > 100))
    errors.years = fr ? "De 1 à 100 ans" : "Enter 1 to 100 years";
  const end =
    bankRows?.at(-1)?.dueDate ||
    (dated ? form.end : "") ||
    (!dated && !errors.first && !errors.years
      ? form.first
        ? paymentDate(first, years * 12 - form.frequency)
        : paymentDate(start, years * 12)
      : "");
  if (!validDay(end) || end < first)
    errors.end = !end ? required : fr ? "Avant la première échéance" : "Before first payment";
  if (manual) {
    if (errors.first || errors.end) errors.manual = manualError;
    delete errors.first;
    delete errors.end;
    delete errors.years;
  }
  const terms: Agreement = {
    manual: bankRows,
    original: form.imported && form.original ? cents(form.original) : undefined,
    startDate: form.imported && form.startDate ? form.startDate : undefined,
    opening: amount,
    annualRate: rate,
    anchorAtOpening: !form.first && !manual,
    firstDue: first,
    balanceDate: start,
    maturity: end,
    frequency: form.frequency,
    method: form.method,
    insurance: manual ? 0 : cents(form.insurance || "0"),
    fees: manual ? 0 : cents(form.fees || "0"),
    paymentOverride: form.method === "annuity" && form.override ? cents(form.override) : undefined,
    variable: form.variable,
    imported: form.imported,
    notes: form.notes,
  };
  let schedule: ReturnType<typeof buildSchedule> = [];
  if (!Object.keys(errors).length) {
    try {
      schedule = buildSchedule(terms);
    } catch (e) {
      if (manual) errors.manual = manualError;
      else if (e instanceof Error && e.message === "offCycleMaturity")
        errors.end = fr
          ? "Alignez la date sur la fréquence des échéances."
          : "Match the final date to the payment frequency.";
      else
        errors.override = fr
          ? "Vérifiez le montant et la durée du remboursement."
          : "Check the payment amount and term.";
    }
  }
  const split = previewShares(
    selection,
    { properties, units, opening: amount, portfolioId: store.portfolio!.id, currency: form.currency },
    fr,
  );
  const fmt = (n: number) => money(n, form.currency);
  const firstPayment = schedule[0]?.total;
  const finalPayment = schedule.at(-1)?.total;
  const interest = schedule.reduce((n, r) => n + r.interest, 0);
  const fees = schedule.reduce((n, r) => n + r.insurance + r.fees, 0);
  const invalidTerms = Object.keys(errors).length > 0;
  function go(target: number) {
    if (busy) return;
    if (!stale) setError(null);
    if (target > 0 && invalidTerms) {
      setStep(0);
      setAttempted(true);
      return;
    }
    if (target === 2 && split.error) {
      setStep(1);
      setAttempted(true);
      return;
    }
    setStep(target);
    setAttempted(false);
  }
  async function save(status: "active" | "draft") {
    if (busy || stale || invalidTerms || split.error) return;
    setBusy(true);
    setError(null);
    try {
      await store.save(id, loan?.revision ?? 0, {
        reference: form.reference.trim(),
        label: form.label.trim(),
        lender: form.lender.trim(),
        tracking: form.tracking,
        currency: form.currency,
        terms,
        shares: split.shares,
        schedule,
        status,
      });
      onClose();
      navigate("/loans/" + id);
    } catch (e) {
      setError(saveFailure(e));
      setBusy(false);
    }
  }
  const input = (
    key: keyof typeof form,
    label: string,
    type = "text",
    mandatory = false,
    placeholder = "",
  ) => (
    <FormField label={label} required={mandatory} error={attempted && errors[key]}>
      {type === "date" ? (
        <DateInput value={String(form[key])} onChange={(value) => update({ [key]: value })} />
      ) : (
        <Input
          type={type}
          inputMode={
            ["opening", "rate", "insurance", "fees", "override"].includes(key) ? "decimal" : undefined
          }
          value={String(form[key])}
          placeholder={placeholder}
          onChange={(e) => update({ [key]: e.target.value })}
        />
      )}
    </FormField>
  );
  const labels = fr
    ? ["Emprunt", "Biens financés", "Vérification"]
    : ["Loan details", "Financed assets", "Review"];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <FormDialogContent size="large" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {loan ? (fr ? "Modifier l’emprunt" : "Edit loan") : fr ? "Ajouter un emprunt" : "Add loan"}
          </DialogTitle>
        </DialogHeader>
        <div ref={steps} className="grid grid-cols-3 gap-1">
          {labels.map((label, i) => (
            <button
              key={i}
              type="button"
              onClick={() => go(i)}
              aria-current={step === i ? "step" : undefined}
              className="flex flex-col items-center gap-1 rounded-md border p-2 text-xs font-medium aria-[current=step]:border-primary aria-[current=step]:bg-primary/5 aria-[current=step]:text-primary sm:flex-row sm:gap-2 sm:text-sm"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted">{i + 1}</span>
              {label}
            </button>
          ))}
        </div>
        {step === 0 && (
          <>
            <div className="flex flex-wrap gap-4 text-sm">
              {[false, true].map((value) => (
                <label key={String(value)} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="loan-source"
                    checked={form.imported === value}
                    onChange={() => update({ imported: value })}
                  />
                  {value ? (fr ? "Emprunt existant" : "Existing loan") : fr ? "Nouvel emprunt" : "New loan"}
                </label>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {input("label", fr ? "Nom de l’emprunt" : "Loan name", "text", true)}
              {input("lender", fr ? "Banque" : "Lender", "text", true)}
              {input(
                "opening",
                (form.imported
                  ? fr
                    ? "Capital restant dû"
                    : "Outstanding balance"
                  : fr
                    ? "Montant emprunté"
                    : "Loan amount") +
                  " (" +
                  form.currency +
                  ")",
                "text",
                true,
              )}
              {input("rate", fr ? "Taux annuel nominal (%)" : "Annual nominal rate (%)", "text", true)}
              {input(
                "balanceDate",
                form.imported ? (fr ? "Date du solde" : "Balance date") : fr ? "Date de début" : "Start date",
                "date",
                true,
              )}
              {!manual && (
                <div className="min-w-0 space-y-1">
                  {dated
                    ? input("end", fr ? "Dernière échéance" : "Final payment", "date", true)
                    : input("years", fr ? "Durée (années)" : "Duration (years)", "number", true)}
                  {!form.imported && (
                    <button
                      className="block w-fit text-left text-sm text-primary hover:underline"
                      type="button"
                      onClick={() => {
                        if (!dated && end) update({ end });
                        setUseEnd(!dated);
                      }}
                    >
                      {dated
                        ? fr
                          ? "Saisir une durée"
                          : "Enter duration instead"
                        : fr
                          ? "Saisir la date de fin"
                          : "Enter final payment date instead"}
                    </button>
                  )}
                </div>
              )}
            </div>
            {manual && (
              <ManualRows
                value={form.manual}
                update={(manual) => update({ manual })}
                error={attempted ? errors.manual : undefined}
              />
            )}
            {form.method !== "annuity" && attempted && errors.override && (
              <p role="alert" className="text-sm text-destructive">
                {errors.override}
              </p>
            )}
            {firstPayment != null && (
              <dl
                className="grid grid-cols-2 gap-3 border-y py-3 text-sm tabular-nums sm:grid-cols-4"
                aria-live="polite"
              >
                {[
                  [
                    manual
                      ? fr
                        ? "Échéancier fourni"
                        : "Bank schedule"
                      : fr
                        ? "Première échéance estimée"
                        : "Est. first payment",
                    fmt(firstPayment),
                  ],
                  [fr ? "Intérêts" : "Interest", fmt(interest)],
                  [fr ? "Total à rembourser" : "Total repayment", fmt(amount + interest + fees)],
                  [
                    fr ? "Fin · " + schedule.length + " échéances" : "End · " + schedule.length + " payments",
                    formatDate(end),
                  ],
                ].map(([label, v]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            <details
              open={
                (attempted &&
                  !!(
                    errors.override ||
                    errors.reference ||
                    errors.startDate ||
                    errors.original ||
                    errors.insurance ||
                    errors.fees ||
                    errors.first ||
                    (!dated && errors.end)
                  )) ||
                undefined
              }
            >
              <summary className="cursor-pointer text-sm font-medium">
                {fr ? "Paramètres complémentaires" : "Additional settings"}
              </summary>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {form.method === "annuity" &&
                  input(
                    "override",
                    fr ? "Échéance hors frais" : "Instalment before fees",
                    "text",
                    false,
                    firstPayment ? fmt(firstPayment - terms.fees - terms.insurance) : "",
                  )}
                <LoanSelect
                  label={fr ? "Suivi" : "Tracking"}
                  value={form.tracking}
                  onValueChange={(value) => update({ tracking: value as Loan["tracking"] })}
                >
                  <SelectItem value="scheduled">
                    {fr ? "Échéancier estimé" : "Scheduled (estimated)"}
                  </SelectItem>
                  <SelectItem value="actual">{fr ? "Paiements enregistrés" : "Recorded payments"}</SelectItem>
                </LoanSelect>
                {input("reference", fr ? "Référence" : "Reference", "text", true)}
                <div className="min-w-0">
                  <LoanSelect
                    label={fr ? "Devise" : "Currency"}
                    value={form.currency}
                    onValueChange={(value) => {
                      update({ currency: value });
                      select({ assets: [], method: "equal", values: {} });
                    }}
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </LoanSelect>
                  {selection.assets.length > 0 && (
                    <span className="block text-xs font-normal text-muted-foreground mt-1">
                      {fr
                        ? "Changer de devise efface la sélection des biens et des unités, sans convertir les montants."
                        : "Changing currency clears selected properties and units without converting amounts."}
                    </span>
                  )}
                </div>
                <LoanSelect
                  label={fr ? "Remboursement" : "Repayment"}
                  value={form.method}
                  onValueChange={(value) => update({ method: value as LoanMethod, override: "" })}
                >
                  <SelectItem value="annuity">{fr ? "Échéances constantes" : "Fixed instalments"}</SelectItem>
                  <SelectItem value="linear">{fr ? "Capital constant" : "Equal principal"}</SelectItem>
                  <SelectItem value="manual">{fr ? "Échéancier de la banque" : "Bank schedule"}</SelectItem>
                  <SelectItem value="bullet">{fr ? "In fine" : "Interest only"}</SelectItem>
                </LoanSelect>
                <LoanSelect
                  label={fr ? "Fréquence" : "Frequency"}
                  value={String(form.frequency)}
                  onValueChange={(value) => update({ frequency: Number(value) as LoanFrequency })}
                >
                  <SelectItem value="1">{fr ? "Mensuelle" : "Monthly"}</SelectItem>
                  <SelectItem value="3">{fr ? "Trimestrielle" : "Quarterly"}</SelectItem>
                  <SelectItem value="12">{fr ? "Annuelle" : "Annual"}</SelectItem>
                </LoanSelect>
                {form.imported && input("original", fr ? "Montant initial" : "Original loan amount")}
                {form.imported && input("startDate", fr ? "Début du contrat" : "Original start", "date")}
                {!manual && (
                  <>
                    {input("first", fr ? "Première échéance" : "First due date", "date")}
                    {input("insurance", fr ? "Assurance par échéance" : "Insurance per payment")}
                    {input("fees", fr ? "Frais par échéance" : "Fees per payment")}
                  </>
                )}
                {input("notes", "Notes")}
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.variable}
                    onChange={(e) => update({ variable: e.target.checked })}
                  />
                  {fr
                    ? "Taux variable (estimation au taux actuel)"
                    : "Variable rate (estimated at current rate)"}
                </label>
              </div>
            </details>
          </>
        )}
        {step === 1 && (
          <AssetPicker
            valuations={store.values}
            selection={selection}
            select={select}
            split={split}
            currency={form.currency}
            opening={amount}
            payment={schedule[0]}
            attempted={attempted}
          />
        )}
        {step === 2 && (
          <div className="space-y-3 text-sm tabular-nums">
            <h3 className="font-semibold break-words">
              {form.label} · {form.lender}
            </h3>
            <p className="text-muted-foreground">
              {fr
                ? "Ne saisissez pas ces échéances dans les charges. "
                : "Do not also enter these payments as operating costs. "}
              {form.tracking === "scheduled"
                ? fr
                  ? "Solde estimé selon les échéances. Aucun paiement ne sera enregistré automatiquement."
                  : "Balance estimated from the schedule. No payments will be recorded automatically."
                : fr
                  ? "Le solde diminuera uniquement avec les remboursements enregistrés."
                  : "Only recorded repayments will reduce your balance."}
            </p>
            <AssetPicker
              valuations={store.values}
              selection={selection}
              select={select}
              split={split}
              currency={form.currency}
              opening={amount}
              payment={schedule[0]}
              attempted={false}
              review
            />
            {[
              [
                form.imported
                  ? fr
                    ? "Capital restant"
                    : "Opening balance"
                  : fr
                    ? "Capital emprunté"
                    : "Loan amount",
                fmt(amount),
              ],
              [
                fr ? "Taux annuel" : "Annual rate",
                rate.toLocaleString(fr ? "fr-BE" : "en-GB", { maximumFractionDigits: 6 }) + "%",
              ],
              [fr ? "Biens et unités financés" : "Financed assets", split.shares.length],
              [fr ? "Première échéance" : "First payment", formatDate(first) + " · " + fmt(firstPayment)],
              [fr ? "Dernière échéance" : "Final payment", formatDate(end) + " · " + fmt(finalPayment)],
              [fr ? "Intérêts prévus" : "Estimated interest", fmt(interest)],
              [fr ? "Assurance et frais" : "Insurance and fees", fmt(fees)],
              [fr ? "Total à rembourser" : "Total repayment", fmt(amount + interest + fees)],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-wrap justify-between gap-2 border-b pb-2">
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
            {form.override && firstPayment !== finalPayment && (
              <p className="text-warning">
                {fr
                  ? "L’échéance finale est ajustée pour solder le prêt."
                  : "The final payment is adjusted to clear the balance."}
              </p>
            )}
            <details>
              <summary className="cursor-pointer font-medium">
                {fr ? "Échéancier" : "Repayment schedule"} ({schedule.length})
              </summary>
              {schedule.map((r) => (
                <div key={r.dueDate} className="flex justify-between py-1">
                  <span>{formatDate(r.dueDate)}</span>
                  {fmt(r.total)}
                </div>
              ))}
            </details>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {loanSaveMessage(error, fr)}
            {stale && (fr ? " Le rechargement annulera vos modifications." : " Reloading will discard your unsaved edits.")}
          </p>
        )}
        <FormDialogFooter>
          {step === 0 && firstPayment != null && (
            <p className="sm:hidden flex w-full flex-wrap justify-between gap-1 text-sm tabular-nums">
              <span>{fr ? "Première échéance" : "First payment"}</span>
              <strong>{fmt(firstPayment)}</strong>
            </p>
          )}
          {step === 1 && !split.error && (
            <p className="sm:hidden flex w-full flex-wrap justify-between gap-1 text-sm tabular-nums">
              <span>
                {fr ? "Sélection : " : "Selected: "}
                {split.shares.length}
              </span>
              <strong>{fmt(amount)} · 100%</strong>
            </p>
          )}
          <Button
            className={step === 2 ? "max-sm:hidden" : ""}
            variant="ghost"
            disabled={busy}
            onClick={onClose}
          >
            {fr ? "Annuler" : "Cancel"}
          </Button>
          {step > 0 && (
            <Button variant="outline" disabled={busy} onClick={() => go(step - 1)}>
              {fr ? "Retour" : "Back"}
            </Button>
          )}
          {step === 2 && !stale && (
            <Button variant="outline" disabled={busy} onClick={() => save("draft")}>
              {fr ? "Enregistrer le brouillon" : "Save draft"}
            </Button>
          )}
          {stale ? (
            <Button onClick={() => { onClose(); store.reload(); }}>
              {fr ? "Recharger l’emprunt" : "Reload loan"}
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => (step === 2 ? save("active") : go(step + 1))}>
              {step === 2 ? (fr ? "Activer l’emprunt" : "Activate loan") : fr ? "Suivant" : "Next"}
            </Button>
          )}
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>
  );
}
