import { DateInput } from "@/components/shared/DateInput";
import { useState } from "react";
import type { LoanStore } from "@/hooks/use-loans";
import { useSettings } from "@/context/SettingsContext";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialogContent, FormDialogFooter } from "@/components/shared/FormDialog";
import { FormField } from "@/components/shared/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { investment, latestValue, type AssetValue } from "@/lib/loans/value";
import { cents, money } from "@/lib/loans/ledger";
import type { Scope } from "@/lib/loans/report";
import { formatDate } from "@/lib/formatters";
import { validDay } from "@/lib/loans/schedule";

export function AssetValues({
  store,
  scope,
  currency,
  noi,
  period,
  balance,
  billed,
  unknownBalance,
  estimated,
}: {
  store: LoanStore;
  scope: Scope;
  currency: string;
  noi: number;
  period: { start: string; end: string };
  balance: number;
  billed: number;
  unknownBalance: boolean;
  estimated: boolean;
}) {
  const fr = useSettings().locale === "fr";
  const [open, show] = useState(false);
  const [busy, working] = useState(false);
  const [failed, fail] = useState(false);
  const [attempted, attempt] = useState(false);
  const history = (store.values ?? []).filter(
    (v) =>
      v.property_id === scope.propertyId && v.unit_id === (scope.unitId ?? null) && v.currency === currency,
  );
  const current = latestValue(history, scope, period.end);
  const derived = current ? investment(current, balance, noi, period.start) : undefined;
  const fmt = (n: number) => money(n, currency);
  const pct = (n: number) =>
    n.toLocaleString(fr ? "fr-BE" : "en-GB", { style: "percent", maximumFractionDigits: 2 });
  function init(date: string, v?: AssetValue) {
    const text = (amount?: number | null) => (amount == null ? "" : String(amount / 100));
    return {
      date,
      valuation: v?.effective_date === date ? text(v.valuation) : "",
      acquired: v?.acquired ?? "",
      purchase: text(v?.purchase),
      equity: text(v?.equity),
      registration: text(v?.registration),
      notary: text(v?.notary),
      renovation: text(v?.renovation),
    };
  }
  const [form, set] = useState(() => init(store.today, current));
  const existing = history.find((v) => v.effective_date === form.date);
  const errors: Record<string, string> = {};
  const invalid = fr ? "Montant incorrect" : "Invalid amount";
  if (!validDay(form.date) || form.date > store.today) errors.date = fr ? "Date incorrecte" : "Invalid date";
  if (!(cents(form.valuation) > 0)) errors.valuation = invalid;
  for (const k of ["purchase", "registration", "notary", "renovation", "equity"] as const)
    if (form[k] && !Number.isFinite(cents(form[k]))) errors[k] = invalid;
  if (
    form.purchase ||
    form.acquired ||
    cents(form.registration) > 0 ||
    cents(form.notary) > 0 ||
    cents(form.renovation) > 0
  ) {
    if (!(cents(form.purchase) > 0)) errors.purchase = invalid;
    if (!validDay(form.acquired) || form.acquired > form.date)
      errors.acquired = fr ? "Vérifiez la date d’achat" : "Check purchase date";
  }
  async function submit() {
    attempt(true);
    if (Object.keys(errors).length) return;
    working(true);
    try {
      await store.saveValue({
        id: existing?.id,
        currency,
        property_id: scope.propertyId,
        unit_id: scope.unitId ?? null,
        effective_date: form.date,
        valuation: cents(form.valuation),
        acquired: form.acquired || null,
        purchase: form.purchase ? cents(form.purchase) : null,
        equity: form.equity ? cents(form.equity) : null,
        registration: cents(form.registration || "0"),
        notary: cents(form.notary || "0"),
        renovation: cents(form.renovation || "0"),
      });
      show(false);
    } catch {
      fail(true);
    } finally {
      working(false);
    }
  }
  function field(key: keyof typeof form, label: string) {
    const day = key === "date" || key === "acquired";
    return (
      <FormField
        required={key === "date" || key === "valuation"}
        label={label}
        error={attempted ? errors[key] : undefined}
      >
        {day ? (
          <DateInput
            value={form[key]}
            onChange={(v) => {
              set(
                key === "date" && history.some((h) => h.effective_date === v)
                  ? init(v, latestValue(history, scope, v))
                  : { ...form, [key]: v },
              );
            }}
          />
        ) : (
          <Input
            inputMode="decimal"
            value={form[key]}
            onChange={(e) => set({ ...form, [key]: e.target.value })}
          />
        )}
      </FormField>
    );
  }
  return (
    <div className="text-sm space-y-2 border-t pt-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <strong>{fr ? "Valeur et investissement" : "Value and investment"}</strong>
        {store.writable && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              set(init(store.today, current));
              attempt(false);
              fail(false);
              show(true);
            }}
          >
            {fr ? "Renseigner la valeur" : "Set value"}
          </Button>
        )}
      </div>
      {current && derived && (
        <>
          <div className="flex justify-between">
            <span>
              {fr ? "Valeur au " : "Value at "}
              {formatDate(current.effective_date)}
            </span>
            <strong>{fmt(current.valuation)}</strong>
          </div>
          {!unknownBalance && (
            <>
              {estimated && (
                <p className="text-xs text-muted-foreground">
                  {fr ? "Dette estimée selon l’échéancier" : "Debt estimated from schedule"}
                </p>
              )}
              <div className="flex justify-between">
                <span>{fr ? "Valeur nette après dette" : "Value net of debt"}</span>
                <strong>{fmt(derived.netValue)}</strong>
              </div>
              <div className="flex justify-between">
                <span>{fr ? "Dette / valeur" : "Loan to value"}</span>
                <strong>{pct(derived.ltv)}</strong>
              </div>
            </>
          )}
          {derived.invested !== null && (
            <div className="flex justify-between">
              <span>{fr ? "Prix et frais d’achat" : "Purchase and acquisition costs"}</span>
              <strong>{fmt(derived.invested)}</strong>
            </div>
          )}
          {derived.periodYield !== null && derived.invested && (
            <div className="flex justify-between">
              <span>{fr ? "Rendement brut facturé sur la période" : "Gross billed yield for period"}</span>
              <strong>{pct(billed / derived.invested)}</strong>
            </div>
          )}
          {derived.periodYield !== null && (
            <div className="flex justify-between">
              <span>{fr ? "Rendement net sur la période" : "Net yield for this period"}</span>
              <strong>{pct(derived.periodYield)}</strong>
            </div>
          )}
          {history.length > 1 && (
            <details>
              <summary className="cursor-pointer">{fr ? "Historique des valeurs" : "Value history"}</summary>
              {history.map((v) => (
                <p key={v.id}>
                  {formatDate(v.effective_date)} · {fmt(v.valuation)}
                </p>
              ))}
            </details>
          )}
        </>
      )}
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) show(v);
        }}
      >
        <FormDialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>
              {fr ? "Valeur et investissement" : "Value and investment"} · {currency}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Indiquez uniquement la part détenue. Ces montants ne créent pas de charges."
              : "Enter only the owned share. These figures do not create cost entries."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("date", fr ? "Date d’évaluation" : "Valuation date")}
            {field("valuation", fr ? "Valeur estimée" : "Estimated value")}
            {field("acquired", fr ? "Date d’achat" : "Purchase date")}
            {field("purchase", fr ? "Prix d’achat" : "Purchase price")}
            {field("registration", fr ? "Droits d’enregistrement" : "Registration fees")}
            {field("notary", fr ? "Notaire" : "Notary fees")}
            {field("renovation", fr ? "Travaux initiaux" : "Initial renovations")}
            {field("equity", fr ? "Apport personnel total" : "Total cash invested")}
          </div>
          {existing && (
            <p className="text-sm">
              {fr ? "Cette valeur remplacera celle du " : "This will replace the entry for "}
              {formatDate(form.date)}
            </p>
          )}
          {failed && <p role="alert">{fr ? "Échec de l’enregistrement." : "Could not save valuation."}</p>}
          <FormDialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => show(false)}>
              {fr ? "Annuler" : "Cancel"}
            </Button>
            <Button disabled={busy} onClick={submit}>
              {fr ? "Enregistrer" : "Save"}
            </Button>
          </FormDialogFooter>
        </FormDialogContent>
      </Dialog>
    </div>
  );
}
