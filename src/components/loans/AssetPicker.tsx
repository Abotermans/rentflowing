import { Fragment, useState } from "react";
import { ChevronRight } from "lucide-react";
import { latestValue, type AssetValue } from "@/lib/loans/value";
import { parts } from "@/lib/loans/report";
import type { Components } from "@/lib/loans/schedule";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { assetKey, distribute, type Asset, type DistributionMethod } from "@/lib/loans/allocation";
import { cents, money } from "@/lib/loans/ledger";
import { Input } from "@/components/ui/input";
import { LoanSelect } from "./LoanSelect";
import { SelectItem } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import type { Selection, previewShares } from "./selection";
interface Props {
  review?: boolean;
  selection: Selection;
  select: (next: Selection) => void;
  split: ReturnType<typeof previewShares>;
  currency: string;
  opening: number;
  payment: Components;
  attempted: boolean;
  valuations?: AssetValue[];
}

export function AssetPicker({
  selection,
  select,
  split,
  currency,
  opening,
  payment,
  attempted,
  valuations = [],
  review = false,
}: Props) {
  const { properties, units } = useAppData();
  const fr = useSettings().locale === "fr";
  const { assets, method, values } = selection;
  const [query, search] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const q = query.trim().toLowerCase();
  const available = properties.filter((p) => p.currencyCode === currency);
  const byUnit = new Map(units.map((u) => [u.id, u]));
  const applicable = (list: Asset[], kind: DistributionMethod | "frozen") => {
    if (kind === "surface")
      return list.every((a) => a.unitId && (byUnit.get(a.unitId)?.surfaceArea ?? 0) > 0);
    if (kind === "ownership")
      return list.every(
        (a) =>
          a.propertyId === list[0].propertyId &&
          a.unitId &&
          (byUnit.get(a.unitId)?.milliemeShares?.general ?? 0) > 0,
      );
    return kind !== "frozen";
  };
  function choose(list: Asset[]) {
    select({ ...selection, assets: list, method: applicable(list, method) ? method : "equal" });
  }
  const eligible = available.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      units.some((u) => u.propertyId === p.id && (u.unitCode + " " + u.unitLabel).toLowerCase().includes(q)),
  );
  const editing = !review;
  const purchase =
    editing && method === "purchase" ? (fr ? "Prix d’achat" : "Purchase price") + " (" + currency + ")" : "";
  const share = fr ? "Part (%)" : "Share (%)";
  const amount =
    (fr ? "Capital" : "Principal") + (editing && method === "amount" ? " (" + currency + ")" : "");
  const first = fr ? "Première échéance" : "First payment";
  const cost = fr ? "Dont frais et intérêts" : "Included costs";
  const columns = [purchase, share, amount, first, cost].filter(Boolean);
  const cell = (label: string, value: React.ReactNode) => (
    <TableCell className="px-2 py-2 text-right whitespace-nowrap max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:justify-between max-sm:gap-1 max-sm:py-1">
      <span aria-hidden className="text-xs font-normal text-muted-foreground sm:hidden">
        {label}
      </span>
      {value}
    </TableCell>
  );
  const checked = (a: Asset) => assets.some((s) => assetKey(s) === assetKey(a));
  function toggle(a: Asset) {
    const next = assets.filter(
      (s) => s.propertyId !== a.propertyId || (s.unitId && a.unitId && s.unitId !== a.unitId),
    );
    choose(checked(a) ? next : [...next, a]);
  }
  const splitAmount = (value: number) =>
    split.error ? new Map<string, number>() : distribute(value, split.shares);
  const principal = splitAmount(opening);
  const percentages = splitAmount(10000);
  const payments = parts.map((k) => splitAmount(payment[k]));
  const checkbox = (a: Asset, label: string, partial = false) => (
    <label key={assetKey(a)} className="flex items-center gap-2 py-1 text-sm">
      <input
        className="size-4 shrink-0 accent-primary"
        ref={(el) => {
          if (el) el.indeterminate = partial;
        }}
        type="checkbox"
        checked={checked(a)}
        onChange={() => toggle(a)}
      />
      {label}
    </label>
  );
  return (
    <>
      {!review && (
        <div className="space-y-2">
          <h3 className="font-medium">{fr ? "Que finance cet emprunt ?" : "What does this loan finance?"}</h3>
          {(available.length > 4 || units.length > 10) && (
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                setExpanded({});
              }}
              aria-label={fr ? "Rechercher un bien ou une unité" : "Search properties or units"}
              placeholder={fr ? "Rechercher un bien ou une unité" : "Search properties or units"}
            />
          )}
          <p className="text-sm text-muted-foreground" role="status">
            {fr ? "Sélection : " : "Selected: "}
            {assets.length}
          </p>
          {!available.length && (
            <p className="text-sm text-muted-foreground">
              {fr ? "Aucun bien dans cette devise." : "No property in this currency."}
            </p>
          )}
          {!!available.length && !eligible.length && <p>{fr ? "Aucun résultat" : "No results"}</p>}
          {!!eligible.length && (
            <div className="rounded-lg border">
              <Table aria-label={fr ? "Biens à financer" : "Assets to finance"} className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-10">{fr ? "Bien / unité" : "Property / unit"}</TableHead>
                    <TableHead className="w-20 text-right">{fr ? "Unités" : "Units"}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {eligible.map((p) => {
                    const children = units.filter(
                      (u) => u.propertyId === p.id && u.currentStatus !== "archived",
                    );
                    const selected = assets.filter((a) => a.propertyId === p.id && a.unitId).length;
                    const whole = { propertyId: p.id, unitId: null };
                    const open = expanded[p.id] ?? !!q;
                    return (
                      <Fragment key={p.id}>
                        <TableRow>
                          <TableCell className="px-1 py-1 font-medium [overflow-wrap:anywhere]">
                            <div className="flex items-center">
                              {children.length ? (
                                <button
                                  type="button"
                                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted hover:text-primary"
                                  aria-label={
                                    (fr ? "Choisir les unités" : "Choose units") +
                                    " · " +
                                    p.name +
                                    " (" +
                                    selected +
                                    "/" +
                                    children.length +
                                    ")"
                                  }
                                  aria-expanded={open}
                                  onClick={() => setExpanded({ ...expanded, [p.id]: !open })}
                                >
                                  <ChevronRight
                                    aria-hidden
                                    className={open ? "size-4 rotate-90" : "size-4"}
                                  />
                                </button>
                              ) : (
                                <span className="w-9 shrink-0" />
                              )}
                              {checkbox(whole, p.name, selected > 0)}
                            </div>
                          </TableCell>
                          <TableCell className="text-right py-1">
                            {children.length ? selected + "/" + children.length : "–"}
                          </TableCell>
                        </TableRow>
                        {open &&
                          children
                            .filter(
                              (u) =>
                                !q ||
                                p.name.toLowerCase().includes(q) ||
                                (u.unitCode + " " + u.unitLabel).toLowerCase().includes(q),
                            )
                            .map((u) => (
                              <TableRow key={u.id} className="bg-muted/25">
                                <TableCell colSpan={2} className="py-1 pl-16 [overflow-wrap:anywhere]">
                                  {checkbox(
                                    { propertyId: p.id, unitId: u.id },
                                    [u.unitCode, u.unitLabel].filter(Boolean).join(" · "),
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
      {!!assets.length && (
        <>
          {!review && (assets.length > 1 || method !== "equal") && (
            <LoanSelect
              inline
              label={fr ? "Répartition" : "Distribution"}
              value={method}
              onValueChange={(value) => {
                const next = value as DistributionMethod;
                const source =
                  next === "purchase"
                    ? new Map(
                        assets.flatMap((a) => {
                          const v = latestValue(
                            valuations,
                            { propertyId: a.propertyId, unitId: a.unitId ?? undefined },
                            "9999-12-31",
                          );
                          return v?.purchase && v.currency === currency
                            ? [[assetKey(a), v.purchase] as const]
                            : [];
                        }),
                      )
                    : next === "percent"
                      ? percentages
                      : principal;
                select({
                  assets,
                  method: next,
                  values: Object.fromEntries([...source].map(([key, v]) => [key, String(v / 100)])),
                });
              }}
            >
              {method === "frozen" && (
                <SelectItem value="frozen">
                  {fr ? "Répartition enregistrée" : "Saved distribution"}
                </SelectItem>
              )}
              <SelectItem value="equal">{fr ? "À parts égales" : "Equally"}</SelectItem>
              {applicable(assets, "surface") && (
                <SelectItem value="surface">{fr ? "Surface" : "Floor area"}</SelectItem>
              )}
              {applicable(assets, "ownership") && (
                <SelectItem value="ownership">{fr ? "Millièmes" : "Ownership shares"}</SelectItem>
              )}
              <SelectItem value="purchase">{fr ? "Prix d’achat" : "Purchase price"}</SelectItem>
              <SelectItem value="amount">{fr ? "Montants" : "Custom amounts"}</SelectItem>
              <SelectItem value="percent">{fr ? "Pourcentages" : "Custom percentages"}</SelectItem>
            </LoanSelect>
          )}
          {!review && method === "purchase" && (
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Saisissez les prix d’achat pour répartir l’emprunt. Les valeurs enregistrées ne seront pas modifiées."
                : "Enter purchase prices to split the loan. Saved asset values will not change."}
            </p>
          )}
          {assets.some((a) => a.unitId === null) && (
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Un bien sélectionné en entier ne répartit pas sa dette entre les unités."
                : "Whole-property debt stays at property level unless you split it by unit."}
            </p>
          )}
          <div className="min-w-0 rounded-lg border">
            <Table aria-label={fr ? "Répartition de l’emprunt" : "Loan allocation"} className="max-sm:block">
              <TableHeader className="max-sm:sr-only">
                <TableRow>
                  <TableHead className="px-2">{fr ? "Bien / unité" : "Property / unit"}</TableHead>
                  {columns.map((label) => (
                    <TableHead key={label} className="px-2 text-right whitespace-normal">
                      {label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className="max-sm:block">
                {assets.map((a) => {
                  const key = assetKey(a);
                  const name = [
                    properties.find((p) => p.id === a.propertyId)?.name,
                    a.unitId && byUnit.get(a.unitId)?.unitCode,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  const edit = (
                    <Input
                      aria-label={name}
                      inputMode="decimal"
                      className="ml-auto w-24 text-right"
                      value={values[key] ?? ""}
                      aria-invalid={attempted && !(cents(values[key] ?? "") > 0)}
                      onChange={(e) => select({ ...selection, values: { ...values, [key]: e.target.value } })}
                    />
                  );
                  return (
                    <TableRow key={key} className="max-sm:block max-sm:py-2">
                      <TableCell className="px-2 py-2 font-medium [overflow-wrap:anywhere] max-sm:block">
                        {name}
                      </TableCell>
                      {purchase && cell(purchase, edit)}
                      {cell(
                        share,
                        editing && method === "percent"
                          ? edit
                          : split.error
                            ? "–"
                            : (percentages.get(key)! / 100).toLocaleString(fr ? "fr-BE" : "en-GB") + "%",
                      )}
                      {cell(
                        amount,
                        editing && method === "amount"
                          ? edit
                          : split.error
                            ? "–"
                            : money(principal.get(key)!, currency),
                      )}
                      {cell(
                        first,
                        split.error
                          ? "–"
                          : money(
                              payments.reduce((n, map) => n + map.get(key)!, 0),
                              currency,
                            ),
                      )}
                      {cell(
                        cost,
                        split.error
                          ? "–"
                          : money(
                              payments.slice(1).reduce((n, map) => n + map.get(key)!, 0),
                              currency,
                            ),
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
              {!split.error && (
                <TableFooter className="max-sm:block">
                  <TableRow className="font-semibold max-sm:block max-sm:py-2">
                    <TableCell colSpan={purchase ? 2 : 1} className="px-2 py-2 max-sm:block">
                      Total
                    </TableCell>
                    {cell(share, "100%")}
                    {cell(amount, money(opening, currency))}
                    {cell(
                      first,
                      money(
                        parts.reduce((n, k) => n + payment[k], 0),
                        currency,
                      ),
                    )}
                    {cell(
                      cost,
                      money(
                        parts.slice(1).reduce((n, k) => n + payment[k], 0),
                        currency,
                      ),
                    )}
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </>
      )}
      {split.error && (attempted || assets.length > 0) && (
        <p role="alert" className="text-sm text-destructive">
          {split.error}
        </p>
      )}
    </>
  );
}
