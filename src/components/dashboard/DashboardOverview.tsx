import { MonthInput } from "@/components/shared/MonthInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatCurrency, normalizeCurrencyCode } from "@/lib/formatters";
import { buildDashboardSeries, shiftDashboardMonth } from "@/lib/dashboardSeries";

interface DashboardOverviewProps {
  currentMonth: string;
  occupancyRate: number;
  occupied: number;
  vacant: number;
  reserved: number;
  unavailable: number;
}

export function DashboardOverview({ currentMonth, occupancyRate, occupied, vacant, reserved, unavailable }: DashboardOverviewProps) {
  const { receivableItems, cashReceipts, properties } = useAppData();
  const { t, locale } = useSettings();
  const [month, setMonth] = useState(currentMonth);
  const currencies = useMemo(() => [...new Set([
    ...properties.map(p => normalizeCurrencyCode(p.currencyCode)),
    ...receivableItems.map(item => normalizeCurrencyCode(item.currencyCode)),
    ...cashReceipts.map(item => normalizeCurrencyCode(item.currencyCode)),
  ])].sort(), [properties, receivableItems, cashReceipts]);
  const [currencyChoice, setCurrencyChoice] = useState("");
  const currency = currencies.includes(currencyChoice) ? currencyChoice : currencies[0] ?? "EUR";
  const series = useMemo(() => buildDashboardSeries(receivableItems, cashReceipts, month, currency), [receivableItems, cashReceipts, month, currency]);
  const numberLocale = locale === "fr" ? "fr-BE" : "en-GB";
  const monthLabel = (value: string) => new Intl.DateTimeFormat(numberLocale, { month: "short", timeZone: "UTC" }).format(new Date(`${value}-15T12:00:00Z`));
  const occupancy = [
    { name: t("dashboard.occupied"), value: occupied, color: "hsl(var(--primary))" },
    { name: t("dashboard.vacantUnits"), value: vacant, color: "hsl(var(--chart-collected))" },
    { name: t("dashboard.reservedUnits"), value: reserved, color: "hsl(var(--chart-reserved))" },
    { name: t("dashboard.unavailableUnits"), value: unavailable, color: "hsl(var(--border))" },
  ];
  const hasUnits = occupancy.some(item => item.value > 0);

  return <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(15rem,1fr)]">
    <Card className="min-w-0">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 px-5 pb-3 pt-5">
        <CardTitle className="text-sm">{t("dashboard.cashflow")}</CardTitle>
        <div className="flex min-w-0 items-center gap-1.5">
          {currencies.length > 1 && (
            <Select value={currency} onValueChange={setCurrencyChoice}>
              <SelectTrigger aria-label={t("dashboard.chartCurrency")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {currencies.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="flex min-w-0 items-center rounded-md border bg-background">
            <Button variant="ghost" size="icon" aria-label={t("dashboard.previousMonth")} title={t("dashboard.previousMonth")} onClick={() => setMonth(value => shiftDashboardMonth(value, -1))}><ChevronLeft /></Button>
            <MonthInput label={t("dashboard.chartPeriod")} value={month} onChange={setMonth} />
            <Button variant="ghost" size="icon" aria-label={t("dashboard.nextMonth")} title={t("dashboard.nextMonth")} onClick={() => setMonth(value => shiftDashboardMonth(value, 1))}><ChevronRight /></Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-4">
        <div className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" />{t("dashboard.scheduledSeries")}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-collected))]" />{t("dashboard.receivedSeries")}</span>
        </div>
        <div className="dashboard-chart" role="img" aria-label={`${t("dashboard.chartSummary")} — ${currency}`}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={series} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} accessibilityLayer>
              <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 5" vertical={false} />
              <XAxis dataKey="month" tickFormatter={monthLabel} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} dy={8} />
              <YAxis width={48} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickFormatter={value => new Intl.NumberFormat(numberLocale, { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
              <Tooltip labelFormatter={value => monthLabel(String(value))} formatter={(value: number, name: string) => [formatCurrency(value, currency, numberLocale), name === "due" ? t("dashboard.scheduledSeries") : t("dashboard.receivedSeries")]} contentStyle={{ borderRadius: 6, border: "1px solid hsl(var(--border))", background: "hsl(var(--background))", fontSize: 12 }} />
              <Area type="monotone" dataKey="due" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.04} strokeWidth={2} isAnimationActive={false} />
              <Area type="monotone" dataKey="received" stroke="hsl(var(--chart-collected))" fill="hsl(var(--chart-collected))" fillOpacity={0.06} strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <details className="mt-4 border-t pt-3 text-xs">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-muted-foreground"><span>{t("dashboard.monthDue")}</span><strong className="text-foreground">{formatCurrency(series[6].due, currency, numberLocale)}</strong></summary>
          <table className="mt-3 w-full text-left tabular-nums"><caption className="sr-only">{t("dashboard.chartSummary")}</caption><thead><tr><th scope="col">{t("table.date")}</th><th scope="col" className="text-right">{t("dashboard.scheduledSeries")}</th><th scope="col" className="text-right">{t("dashboard.receivedSeries")}</th></tr></thead><tbody>{series.map(row => <tr key={row.month}><td className="py-2">{row.month}</td><td className="text-right">{formatCurrency(row.due, currency, numberLocale)}</td><td className="text-right">{formatCurrency(row.received, currency, numberLocale)}</td></tr>)}</tbody></table>
        </details>
      </CardContent>
    </Card>
    <Card className="min-w-0">
      <CardHeader className="px-5 pb-0 pt-5"><CardTitle className="text-sm">{t("dashboard.occupancyTitle")}</CardTitle></CardHeader>
      <CardContent className="px-5 pb-5">
        <div className="relative mx-auto h-56 w-full max-w-64" role="img" aria-label={`${t("dashboard.occupancyRate")}: ${occupancyRate}%`}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}><PieChart><Pie data={hasUnits ? occupancy : [{ name: "", value: 1, color: "hsl(var(--border))" }]} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="81%" startAngle={90} endAngle={-270} strokeWidth={0} isAnimationActive={false}>{(hasUnits ? occupancy : [{ name: "empty", color: "hsl(var(--border))" }]).map(item => <Cell key={item.name} fill={item.color} />)}</Pie></PieChart></ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-bold tabular-nums">{occupancyRate}%</span><span className="mt-1 text-[11px] text-muted-foreground">{t("dashboard.occupancyBasis")}</span></div>
        </div>
        <dl className="space-y-3">{occupancy.map(item => <div key={item.name} className="flex items-center justify-between gap-3 text-xs"><dt className="flex min-w-0 items-center gap-2 text-muted-foreground"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />{item.name}</dt><dd className="font-semibold tabular-nums">{item.value}</dd></div>)}</dl>
      </CardContent>
    </Card>
  </div>;
}
