import { Link } from "react-router-dom";
import { useSettings } from "@/context/SettingsContext";
import { useIntegrityState } from "@/hooks/use-integrity-state";
import { useCostPayments } from "@/hooks/use-cost-payments";
import type { LoanStore } from "@/hooks/use-loans";
import { recordedCash } from "@/lib/loans/cash";
import { latestValue } from "@/lib/loans/value";
import { money } from "@/lib/loans/ledger";
import type { Scope } from "@/lib/loans/report";
import { Button } from "@/components/ui/button";

export function CashSummary({
  store,
  incomplete,
  scope,
  currency,
  period,
}: {
  store: LoanStore;
  incomplete: boolean;
  scope: Scope;
  currency: string;
  period: { start: string; end: string };
}) {
  const fr = useSettings().locale === "fr";
  const state = useIntegrityState();
  const { payments, reload } = useCostPayments(store.portfolio?.id);
  if (payments === null)
    return (
      <p role="alert" className="text-sm">
        {fr ? "Trésorerie indisponible" : "Cash flow unavailable"}{" "}
        <Button variant="link" onClick={reload}>
          {fr ? "Réessayer" : "Retry"}
        </Button>
      </p>
    );
  if (!payments) return null;
  const r = recordedCash(state, store.loans, payments, currency, period.start, period.end, scope);
  const value = latestValue(store.values ?? [], scope, period.end);
  const ratio =
    value?.equity &&
    r.net !== null &&
    value.currency === currency &&
    !r.estimated &&
    !incomplete &&
    value.acquired &&
    value.acquired <= period.start
      ? r.net / value.equity
      : null;
  return (
    <details className="text-sm border-t pt-3">
      <summary className="cursor-pointer font-medium">
        {fr ? "Trésorerie enregistrée" : "Recorded cash flow"} ·{" "}
        <strong className={r.net !== null && r.net < 0 ? "text-destructive" : ""}>
          {r.net === null ? (fr ? "Incomplète" : "Incomplete") : money(r.net, currency)}
        </strong>
      </summary>
      {[
        [fr ? "Loyers et charges encaissés" : "Allocated rental receipts", r.income],
        [fr ? "Charges décaissées" : "Costs paid", r.expenses],
        [fr ? "Emprunts remboursés" : "Loan payments", r.repayments],
      ].map(([label, amount]) => (
        <div key={label} className="flex justify-between gap-3 mt-2">
          <span>{label}</span>
          <strong>{amount === null ? (fr ? "Indisponible" : "Unavailable") : money(Number(amount), currency)}</strong>
        </div>
      ))}
      {r.unassignedIncome !== 0 && <p className="text-xs text-muted-foreground">
        {fr ? "Dont encaissements non répartis entre les unités : " : "Includes receipts not assigned to units: "}
        {money(r.unassignedIncome, currency)}
      </p>}
      {!!r.warnings.size && <p role="alert" className="text-sm text-warning">
        {fr ? "Vérifiez les quotes-parts de loyer et de charges des unités." : "Check unit rent and charge shares."}
      </p>}
      {ratio !== null && (
        <div className="flex justify-between gap-3 mt-2">
          <span>{fr ? "Trésorerie / apport sur la période" : "Cash on cash for period"}</span>
          <strong>
            {ratio.toLocaleString(fr ? "fr-BE" : "en-GB", { style: "percent", maximumFractionDigits: 2 })}
          </strong>
        </div>
      )}
      <p className="text-xs text-muted-foreground mt-2">
        {fr
          ? "Uniquement les encaissements affectés et les débits enregistrés. Hors garanties, estimations et emprunts débloqués."
          : "Allocated receipts and recorded outflows only. Excludes deposits, estimates and loan proceeds."}
      </p>
      {r.repayments === null && <p className="text-xs text-warning">
        {fr ? "Les remboursements antérieurs à la reprise du solde sont inconnus." : "Payments before the imported loan balance are unknown."}
      </p>}
      {r.estimated && (
        <p className="text-xs text-warning">
          {fr ? "Les remboursements estimés ne sont pas inclus." : "Estimated repayments are not included."}
        </p>
      )}
      <Link
        className="block mt-2 hover:text-primary"
        to={
          "/reports?" +
          new URLSearchParams({ tab: "cash-flow", property: scope.propertyId, unit: scope.unitId ?? "" })
        }
      >
        {fr ? "Voir les prévisions sur 12 mois" : "View 12-month forecast"}
      </Link>
    </details>
  );
}
