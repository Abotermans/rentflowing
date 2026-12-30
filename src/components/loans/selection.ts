import {
  assetKey,
  distribute,
  proposeShares,
  type Asset,
  type DistributionMethod,
  type Share,
} from "@/lib/loans/allocation";
import { cents, money } from "@/lib/loans/ledger";
export interface Selection {
  assets: Asset[];
  method: DistributionMethod | "frozen";
  values: Record<string, string>;
}

export function previewShares(
  selection: Selection,
  context: Parameters<typeof proposeShares>[2],
  fr: boolean,
) {
  const { assets, method, values } = selection;
  const manual = method === "purchase" || method === "amount" || method === "percent";
  const inputs = Object.fromEntries(assets.map((a) => [assetKey(a), cents(values[assetKey(a)] ?? "")]));
  try {
    if (method === "frozen") {
      proposeShares(assets, "equal", context);
      const frozen = assets as Share[];
      distribute(context.opening, frozen);
      return { shares: frozen, error: "" };
    }
    const shares = proposeShares(assets, method, { ...context, values: inputs });
    return { shares, error: "" };
  } catch (e) {
    const difference =
      (method === "percent" ? 10000 : context.opening) - Object.values(inputs).reduce((a, b) => a + b, 0);
    const delta = !Number.isFinite(difference)
      ? ""
      : method === "percent"
        ? Math.abs(difference) / 100 + "%"
        : money(Math.abs(difference), context.currency);
    const reason = e instanceof Error ? e.message : "";
    const error = !assets.length
      ? fr
        ? "Sélectionnez un bien ou une unité."
        : "Select a property or unit."
      : reason === "currencyMismatch"
        ? fr
          ? "Les devises doivent correspondre."
          : "Select assets in the loan currency."
        : manual && reason === "allocationMismatch"
          ? (difference > 0
              ? fr
                ? "Reste à répartir : "
                : "Left to allocate: "
              : fr
                ? "Excédent : "
                : "Overallocated: ") + delta
          : manual
            ? fr
              ? "Saisissez une part positive par ligne."
              : "Enter a positive share on every row."
            : method === "surface"
              ? fr
                ? "Sélectionnez des unités avec une surface."
                : "Select units with a recorded area."
              : method === "ownership"
                ? fr
                  ? "Sélectionnez des unités du même bien avec des millièmes."
                  : "Select units in one property with ownership shares."
                : fr
                  ? "Vérifiez les biens sélectionnés."
                  : "Review the selected assets.";
    return { shares: [] as Share[], error };
  }
}
