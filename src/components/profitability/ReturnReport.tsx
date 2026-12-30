import type { ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useSettings } from "@/context/SettingsContext";
import { formatCurrency, formatDate } from "@/lib/formatters";
import { presets, percent, type useReportPeriod } from "./reportDisplay";
import type { Profitability } from "@/lib/profitability";
import { cn } from "@/lib/utils";

function Label({ label, hint }: { label: string; hint?: string }) {
  return <div className="flex items-center gap-1 text-sm text-muted-foreground">
    <span>{label}</span>
    {hint && <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} className="inline-grid size-5 shrink-0 place-items-center rounded hover:text-foreground">
          <Info className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-[min(17rem,85vw)]">{hint}</TooltipContent>
    </Tooltip>}
  </div>;
}

function Line({ label, value, hint, total }: { label: string; value: string; hint?: string; total?: boolean }) {
  return <div className={cn("flex flex-wrap items-baseline justify-between gap-x-3 py-1 text-sm", total && "mt-1 border-t pt-2 font-semibold")}>
    <Label label={label} hint={hint} />
    <span className="ml-auto">{value}</span>
  </div>;
}

type Props = ReturnType<typeof useReportPeriod> & {
  report: Profitability;
  locale: string;
  scope: "property" | "unit";
  allInclusive?: boolean;
  flatRate?: boolean;
  children?: ReactNode;
};

export function ReturnReport({ report: p, locale, preset, setPreset, period, scope, flatRate, allInclusive, children }: Props) {
  const { t } = useSettings();
  const { revenue: income, costs, recovery } = p;
  const money = (amount: number) => formatCurrency(amount, p.currencyCode, locale);
  const pct = (value: number | null) => percent(value, locale);
  const unit = scope === "unit";
  const warnings = [
    p.currencyMismatches.length && t("prof.currencyMismatch").replace("{expected}", p.currencyCode).replace("{found}", p.currencyMismatches.join(", ")),
    p.assignmentMismatchCount && t("prof.assignmentMismatch").replace("{count}", String(p.assignmentMismatchCount)),
    unit && p.unitAttributionIssueCount && t("prof.unitAttributionIssue").replace("{count}", String(p.unitAttributionIssueCount)),
    !unit && p.scheduleCycleIssueCount && t("prof.scheduleCycleIssue").replace("{count}", String(p.scheduleCycleIssueCount)),
  ].filter(Boolean);
  const bars = [
    { label: t("prof.kpi.billedRent"), hint: t("prof.kpi.billedRentHint"), amount: income.billedRent, color: "bg-primary" },
    { label: t("prof.kpi.collectedRent"), hint: t("prof.kpi.collectedRentHint"), amount: income.receivedRent, color: "bg-[hsl(var(--chart-collected))]" },
    { label: t("prof.summary.costs"), hint: t("prof.recovery.ownerBorneHint"), amount: recovery.ownerBorne, color: "bg-[hsl(var(--chart-reserved))]" },
  ];
  const scale = Math.max(...bars.map(bar => Math.abs(bar.amount ?? 0)));
  return <Collapsible defaultOpen asChild>
    <Card className="min-w-0">
      <CardHeader className="space-y-0 px-4 py-3 sm:px-6">
        <CardTitle className="text-base">
          <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 text-left">
            {t("prof.title")}
            <ChevronDown className="size-4 shrink-0 group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
        </CardTitle>
      </CardHeader>
      <CollapsibleContent>
        <CardContent className="space-y-5 px-4 tabular-nums [overflow-wrap:anywhere] sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {preset !== "all" ? formatDate(period.start) : t("prof.period.all")} – {formatDate(period.end)}
            </span>
            <div className="flex flex-wrap rounded-md bg-muted p-1">
              {presets.map(key => <button key={key} type="button" aria-pressed={key === preset}
                className="h-9 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
                onClick={() => setPreset(key)}>{t(`prof.period.${key}`)}</button>)}
            </div>
          </div>
          {warnings.length ? warnings.map(message => <Alert key={String(message)} variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>) :
          <TooltipProvider delayDuration={200}>
            <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div>
                <Label label={t("prof.net")} hint={t("prof.kpi.noiHint")} />
                <p className={cn("my-1 text-2xl font-semibold sm:text-3xl", p.noi < 0 && "text-destructive")}>{money(p.noi)}</p>
                <div className="flex flex-wrap items-center gap-x-2">
                  <Label label={t("prof.margin")} hint={t("prof.kpi.noiMarginHint")} />
                  <strong className={cn("text-sm", p.noi < 0 ? "text-destructive" : p.noi > 0 && "text-success")}>{pct(p.noiMargin)}</strong>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{t("prof.beforeFinancing")}</p>
              </div>
              <div className="space-y-3">
                {bars.map(bar => <div key={bar.label}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2">
                    <Label label={bar.label} hint={bar.hint} />
                    <span className="ml-auto text-sm font-medium">{bar.amount == null ? t("advanceCycle.unknown") : money(bar.amount)}</span>
                  </div>
                  <div aria-hidden className="h-2 overflow-hidden rounded-sm bg-muted">
                    <div className={cn("h-full rounded-sm", bar.color)}
                      style={{ width: `${scale ? Math.abs(bar.amount ?? 0) / scale * 100 : 0}%` }} />
                  </div>
                </div>)}
              </div>
            </div>
            {!flatRate && !allInclusive && Math.abs(recovery.regularizationDelta) > 0.5 &&
              <p className="border-l-2 border-amber-500 pl-3 text-sm">{t("prof.recovery.regularizationNote")} <strong>{money(recovery.regularizationDelta)}</strong></p>}
            {allInclusive && <section className="border-t pt-4">
              <h4 className="mb-2 text-sm font-semibold">{t("leases.allInclusive.badge")}</h4>
              <Line label={t("prof.allInclusive.billedAmount")} value={money(income.billedRent)} />
              <Line label={t("prof.allInclusive.netContribution")} value={money(income.billedRent - costs.totalActual)} hint={t("prof.allInclusive.netContributionHint")} />
              <Line label={t("prof.allInclusive.occupancyCostRatio")} value={pct(income.billedRent > 0 ? costs.totalActual / income.billedRent : null)} hint={t("prof.allInclusive.occupancyCostRatioHint")} />
            </section>}
            <details className="group border-t pt-3">
              <summary className="flex cursor-pointer items-center justify-between text-sm font-medium hover:text-primary">
                {t("prof.breakdown")}<ChevronDown className="size-4 group-open:rotate-180" />
              </summary>
              <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:gap-10">
                <div>
                  <h4 className="mb-2 text-sm font-semibold">{t("prof.group.income")}</h4>
                  <Line label={t("prof.kpi.paidOnRentDue")} value={money(income.collectedRent)} />
                  {income.undatedRent > 0 && <Line label={t("prof.kpi.undatedRent")} value={money(income.undatedRent)} />}
                  <Line label={t("prof.kpi.theoreticalRent")} hint={t("prof.kpi.theoreticalRentHint")} value={money(income.theoreticalRent)} />
                  <Line label={t("prof.kpi.vacancyLoss")} hint={t("prof.kpi.vacancyLossHint")} value={money(income.vacancyLoss)} />
                  <Line label={t("prof.kpi.unpaidLoss")} hint={t("prof.kpi.unpaidLossHint")} value={money(income.unpaidLoss)} />
                  <Line total label={t("prof.effective")} hint={t("prof.kpi.egiHint")} value={money(income.egi)} />
                  <Line label={t("prof.expenseRatio")} hint={t("prof.kpi.oerHint")} value={pct(p.oer)} />
                  <h4 className="mb-2 mt-5 text-sm font-semibold">{t("prof.costs.title")}</h4>
                  {unit ? <>
                    <Line label={t("prof.costs.directUnitCharges")} value={money(costs.directCharges)} />
                    <Line label={t("prof.costs.directUnitTaxes")} value={money(costs.directTaxes)} />
                    <Line label={t("prof.costs.allocPropCharges")} value={money(costs.allocatedCharges)} />
                    <Line label={t("prof.costs.allocPropTaxes")} value={money(costs.allocatedTaxes)} />
                  </> : <>
                    <Line label={t("prof.costs.directProperty") + " · " + t("prof.costs.charges")} value={money(costs.directCharges)} />
                    <Line label={t("prof.costs.directProperty") + " · " + t("prof.costs.taxes")} value={money(costs.directTaxes)} />
                    <Line label={t("prof.costs.directUnitCharges")} value={money(costs.allocatedCharges)} />
                    <Line label={t("prof.costs.directUnitTaxes")} value={money(costs.allocatedTaxes)} />
                  </>}
                  <Line label={t("prof.kpi.actualCharges")} hint={unit ? t("prof.kpi.actualChargesHint") : undefined} value={money(costs.directCharges + costs.allocatedCharges)} />
                  <Line label={t("prof.kpi.actualTaxes")} hint={unit ? t("prof.kpi.actualTaxesHint") : undefined} value={money(costs.directTaxes + costs.allocatedTaxes)} />
                  <Line total label={t("prof.costs.totalActual")} value={money(costs.totalActual)} />
                  {!unit && costs.propertyOnly > 0 && <Line label={t("costs.propertyLevel")} value={money(costs.propertyOnly)} />}
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-semibold">{t("prof.recovery.title")}</h4>
                  <Line label={t("prof.recovery.provisionsBilled")} value={money(recovery.provisionsBilled)} />
                  <Line label={t("prof.recovery.provisionsCollected")} value={money(recovery.provisionsCollected)} />
                  <Line label={t("prof.recovery.actualRecoverable")} value={money(recovery.actualRecoverable)} />
                  <Line label={t("prof.recovery.recovered")} hint={t("prof.kpi.recoveredHint")} value={money(recovery.actualRecovered)} />
                  <Line label={t("prof.kpi.recoveryRatio")} hint={t("prof.kpi.recoveryRatioHint")} value={pct(recovery.recoveryRatio)} />
                  {recovery.provisionsSurplus > 0 && <Line label={t("prof.recovery.provisionsSurplus")} value={money(recovery.provisionsSurplus)} />}
                  <Line label={t("prof.recovery.regularizationDelta")} hint={t("prof.recovery.regularizationHint")} value={money(recovery.regularizationDelta)} />
                  <Line total label={t("prof.summary.costs")} value={money(recovery.ownerBorne)} />
                  {flatRate && <p className="mt-3 text-xs text-muted-foreground">{t("prof.recovery.flatRateNote")}</p>}
                </div>
              </div>
            </details>
            {children}
          </TooltipProvider>}
        </CardContent>
      </CollapsibleContent>
    </Card>
  </Collapsible>;
}
