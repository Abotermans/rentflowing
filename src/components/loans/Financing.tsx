import { CashSummary } from "./CashSummary";
import { AssetValues } from "./AssetValues";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useLoans } from "@/hooks/use-loans";
import { useSettings } from "@/context/SettingsContext";
import { Button } from "@/components/ui/button";
import { LoanDialog } from "./LoanDialog";
import { financeReport, matches, type Scope } from "@/lib/loans/report";
import { money } from "@/lib/loans/ledger";

export function Financing({
  scope,
  period,
  noi,
  billed,
  currency,
}: {
  scope: Scope;
  period: { start: string; end: string };
  noi: number;
  billed: number;
  currency: string;
}) {
  const fr = useSettings().locale === "fr";
  const store = useLoans(true);
  const [adding, add] = useState(false);
  const loans = store.loans.filter(
    (l) => l.status !== "cancelled" && l.shares.some((a) => matches(a, scope)),
  );
  if (store.loading) return <p role="status">{fr ? "Chargement des emprunts…" : "Loading loans…"}</p>;
  if (store.failed)
    return (
      <p role="alert" className="text-sm">
        {fr ? "Financement indisponible." : "Financing unavailable."}{" "}
        <Button size="sm" variant="link" onClick={store.reload}>
          {fr ? "Réessayer" : "Retry"}
        </Button>
      </p>
    );
  if (loans.some((l) => l.currency !== currency))
    return <p role="alert">{fr ? "Devise de l’emprunt incompatible" : "Loan currency mismatch"}</p>;
  const financed = loans.some(
    (l) => l.status !== "draft" && l.shares.some((a) => matches(a, scope) && a.effectiveDate <= period.end),
  );
  const result = financeReport(loans, period.start, period.end, scope);
  const incomplete = result.incomplete;
  const operating = Math.round(noi * 100);
  const after = operating - result.total;
  const fmt = (n: number) => money(n === 0 ? 0 : n, currency);
  const labels = [
    [fr ? "Intérêts" : "Interest", fmt(result.scheduled.interest)],
    [
      fr ? "Assurances et frais" : "Insurance and fees",
      fmt(result.scheduled.insurance + result.scheduled.fees),
    ],
    [
      fr ? "Résultat après frais financiers" : "Income after financing costs",
      fmt(operating - result.expense),
    ],

    [
      fr
        ? "Couverture (résultat / capital et intérêts)"
        : "Coverage (operating income / principal and interest)",
      result.service && !incomplete
        ? (operating / result.service).toLocaleString(fr ? "fr-BE" : "en-GB", { maximumFractionDigits: 2 }) +
          "×"
        : "–",
    ],
    [
      result.estimated
        ? fr
          ? "Capital restant estimé"
          : "Estimated outstanding"
        : fr
          ? "Capital restant dû"
          : "Outstanding",
      result.balance === null ? (fr ? "Inconnu" : "Unknown") : fmt(result.balance),
    ],
    [
      fr ? "Débits enregistrés, nets des annulations" : "Recorded payments, net of reversals",
      fmt(result.actual.interest + result.actual.insurance + result.actual.principal + result.actual.fees),
    ],
  ];
  return (
    <section className="border-t pt-3 space-y-3">
      <div className="flex items-center flex-wrap justify-between gap-2">
        <h3 className="font-semibold">{fr ? "Financement" : "Financing"}</h3>
        {store.writable && (
          <Button size="sm" variant="outline" onClick={() => add(true)}>
            <Plus className="size-4" />
            {fr ? "Ajouter un emprunt" : "Add loan"}
          </Button>
        )}
      </div>
      {incomplete && (
        <p className="text-sm text-warning">
          {fr
            ? "Historique incomplet avant le solde de départ. Les indicateurs de financement sont limités aux données disponibles."
            : "Loan history before the opening balance is incomplete. Financing figures cover known entries only."}
        </p>
      )}
      {financed && (
        <>
          <div className="flex flex-wrap justify-between gap-2">
            <span>{fr ? "Solde après échéances prévues" : "Remaining after scheduled payments"}</span>
            <strong className={after < 0 ? "text-destructive" : "text-success"}>{fmt(after)}</strong>
          </div>
          <dl className="divide-y border-y text-sm tabular-nums">
            {[
              [fr ? "Résultat d’exploitation" : "Operating income", operating],
              [fr ? "Intérêts, assurances et frais" : "Interest, insurance and fees", -result.expense],
              [fr ? "Capital à rembourser" : "Principal due", -result.scheduled.principal],
            ].map(([label, n]) => (
              <div key={label} className="flex justify-between gap-3 py-2">
                <dt>{label}</dt>
                <dd className="font-medium">{fmt(Number(n))}</dd>
              </div>
            ))}
          </dl>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">
              {fr ? "Détail du calcul" : "Calculation details"}
            </summary>
            <p className="text-muted-foreground my-2">
              {fr
                ? "Le capital réduit le solde disponible, pas le résultat d’exploitation. Les échéances sont prévues, pas nécessairement payées."
                : "Principal reduces the available balance, not operating income. Scheduled payments may not yet be paid."}
            </p>
            {labels.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 py-1">
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </details>
        </>
      )}
      {financed && (
        <Link
          className="block text-sm hover:text-primary"
          to={
            "/reports?" +
            new URLSearchParams({ tab: "loans", property: scope.propertyId, unit: scope.unitId ?? "" })
          }
        >
          {fr ? "Voir le rapport des emprunts" : "View debt report"}
        </Link>
      )}
      {loans.map((l) => (
        <Link className="flex text-sm justify-between hover:text-primary" key={l.id} to={"/loans/" + l.id}>
          <span>
            {l.label} · {l.lender}
          </span>
          <span>{l.reference}</span>
        </Link>
      ))}
      {store.portfolio && (
        <CashSummary
          incomplete={incomplete}
          store={store}
          scope={scope}
          currency={currency}
          period={period}
        />
      )}
      {store.portfolio && !store.values && (
        <p className="text-sm" role="alert">
          {fr ? "Valeurs indisponibles." : "Valuations unavailable."}{" "}
          <Button variant="link" onClick={store.reload}>
            {fr ? "Réessayer" : "Retry"}
          </Button>
        </p>
      )}
      {store.values && (
        <AssetValues
          store={store}
          scope={scope}
          currency={currency}
          period={period}
          noi={operating}
          billed={Math.round(billed * 100)}
          balance={result.knownBalance}
          unknownBalance={result.balance === null}
          estimated={result.estimated}
        />
      )}
      {adding && (
        <LoanDialog
          store={store}
          initial={{
            assets: [{ propertyId: scope.propertyId, unitId: scope.unitId ?? null }],
            method: "equal",
            values: {},
          }}
          onClose={() => add(false)}
        />
      )}
    </section>
  );
}
