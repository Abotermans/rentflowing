import { lazy, Suspense, useState, type ReactNode } from "react";
import { addCalendarDaysISO, calendarDateISO } from "@/lib/calendarToday";
import { useBusinessNow } from "@/hooks/use-business-now";
import { propertyBusinessDateISO } from "@/lib/businessTimeZone";
import { classifyUnitOccupancy, getOccupancyRate } from "@/lib/occupancy";
import { leaseOccupiesOn } from "@/lib/leaseAssignments";
import { inLeaseView, isOpenTicket } from "@/lib/portfolioFollowUp";
import { useAppData } from "@/context/AppContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { GuaranteeStatusBadge } from "@/components/shared/GuaranteeStatusBadge";
import { DoorOpen, TrendingUp, CalendarClock, AlertTriangle, Shield, Bell, Truck, Wrench, ArrowRightLeft, Banknote, ChevronDown, ArrowUpRight, Plus, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate, formatCurrency } from "@/lib/formatters";
import { getTenantFullName, type Unit } from "@/types";
import { useSettings } from "@/context/SettingsContext";
import { isReceivableOutstanding, isReceiptAllocatable } from "@/types/receivables";
import { formatMoneyGroups, sumMoneyByCurrency } from "@/lib/money";
import { overdueAccounts } from "@/lib/receivableBalances";
import { DebtReport } from "@/components/loans/DebtReport";
import { usePortfolio } from "@/context/PortfolioContext";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { DashboardOverview } from "@/components/dashboard/DashboardOverview";
import { Button } from "@/components/ui/button";
import { usePortfolioWriteAccess } from "@/hooks/use-portfolio-write-access";

const LeaseAddDialog = lazy(() => import("@/components/leases/LeaseAddDialog").then(module => ({ default: module.LeaseAddDialog })));

interface DashboardSectionProps {
  title: ReactNode;
  icon: LucideIcon;
  iconClassName?: string;
  children: ReactNode;
  action?: ReactNode;
}

function DashboardSection({ title, icon: Icon, iconClassName, children, action }: DashboardSectionProps) {
  const [open, setOpen] = useState(true);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="flex-row items-center gap-3 space-y-0 px-5 py-4">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <Icon className={cn("h-4 w-4 shrink-0", iconClassName)} />
            <span className="text-sm font-semibold">{title}</span>
            <ChevronDown className={cn("ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
          </CollapsibleTrigger>
          {action}
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="min-w-0 px-0 pb-0">{children}</CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

export default function Dashboard() {
  const { properties, units, leases, leaseUnitAssignments, tenants, receivableItems, cashReceipts, guarantees, tickets } = useAppData();
  const { t } = useSettings();
  const { currentPortfolio } = usePortfolio();
  const canWrite = usePortfolioWriteAccess();
  const [addLeaseOpen, setAddLeaseOpen] = useState(false);
  const showOccupancyOps = !!currentPortfolio?.show_occupancy_operations;

  // Maintenance KPIs
  const openTicketsCount = tickets.filter(tk => isOpenTicket(tk.status)).length;
  const urgentTicketsCount = tickets.filter(tk => (tk.priority === "urgent" || tk.priority === "high") && isOpenTicket(tk.status)).length;
  const businessNow = useBusinessNow();
  const todayISO = calendarDateISO(businessNow);
  const todayForProperty = (propertyId: string) => propertyBusinessDateISO(
    properties.find(property => property.id === propertyId), businessNow,
  );
  const todayForLease = (lease: { propertyId: string }) => todayForProperty(lease.propertyId);
  const thisMonth = todayISO.slice(0, 7);
  const completedThisMonth = tickets.filter(tk => tk.status === "completed" && tk.completedDate?.startsWith(thisMonth)).length;

  const totalUnits = units.length;
  const isActiveLeaseToday = (lease: typeof leases[number]) => leaseOccupiesOn(lease, todayForLease(lease));
  const activeAssignmentForUnit = (unit: Unit) => {
    const today = todayForProperty(unit.propertyId);
    return leaseUnitAssignments.find(a =>
      a.unitId === unit.id &&
      a.startDate <= today &&
      (!a.endDate || a.endDate >= today) &&
      leases.some(l => l.id === a.leaseId && isActiveLeaseToday(l)),
    );
  };
  const occupancyCounts = { occupied: 0, ancillaryLeased: 0, vacant: 0, reserved: 0, unavailable: 0, archived: 0 };
  units.forEach(u => {
    occupancyCounts[classifyUnitOccupancy(u, Boolean(activeAssignmentForUnit(u)))]++;
  });
  const { occupied, ancillaryLeased, vacant } = occupancyCounts;
  const leasedUnits = occupied + ancillaryLeased;
  const occupancyRate = getOccupancyRate(occupied, ancillaryLeased, totalUnits);

  const activeLeases = leases.filter(isActiveLeaseToday);
  const leasesEndingSoon = activeLeases.filter(l => inLeaseView(l, todayForLease(l), "ending"));
  const leasesUnderNotice = activeLeases.filter(l => inLeaseView(l, todayForLease(l), "notice"));

  // Financial KPIs from receivables
  const overdueTenants = overdueAccounts(receivableItems, tenants, leases, properties, businessNow);
  const openReceivables = receivableItems.filter(isReceivableOutstanding);
  const overdueGroups = sumMoneyByCurrency(overdueTenants.flatMap(account => account.overdueGroups));
  const openReceivableGroups = sumMoneyByCurrency(openReceivables.map(ri => ({ amount: ri.outstandingAmount, currencyCode: ri.currencyCode })));

  // Guarantee KPIs
  const pendingGuarantees = guarantees.filter(g => g.status === "pending");
  const incompleteGuarantees = guarantees.filter(g => g.status === "incomplete");

  // Move-in/out/return KPIs
  const upcomingMoveIns = showOccupancyOps
    ? leases.filter(l => l.moveInScheduledDate && !l.moveInActualDate && l.moveInScheduledDate >= todayForLease(l))
    : [];
  const upcomingMoveOuts = showOccupancyOps
    ? leases.filter(l => l.moveOutScheduledDate && !l.moveOutActualDate && l.moveOutScheduledDate >= todayForLease(l))
    : [];
  const upcomingLeaseStarts = showOccupancyOps
    ? leases.filter(l =>
        l.lifecycleStage === "signed" &&
        l.startDate >= todayForLease(l) &&
        l.startDate <= addCalendarDaysISO(todayForLease(l), 30) &&
        !l.moveInScheduledDate,
      )
    : [];
  const returnsPending = showOccupancyOps
    ? leases.filter(l => l.returnStatus === "pending" || l.returnStatus === "in-review")
    : [];

  // Unmatched receipts for dashboard table
  const unmatchedReceipts = cashReceipts.filter(isReceiptAllocatable).slice(0, 5);
  // Compact KPI row — the few numbers that actually drive a decision.
  const kpis = [
    { label: t("dashboard.occupancyRate"), value: `${occupancyRate}%`, sub: `${leasedUnits}/${totalUnits} ${t("dashboard.occupied").toLowerCase()}`, icon: TrendingUp, tone: occupancyRate >= 80 ? "text-success" : "text-warning" },
    { label: t("dashboard.activeLeases"), value: activeLeases.length, sub: `${vacant} ${t("dashboard.vacantUnits")}`, icon: DoorOpen, tone: "text-foreground" },
    { label: t("dashboard.openReceivables"), value: <span className="block space-y-0.5">{openReceivableGroups.length ? openReceivableGroups.map(group => <span key={group.currencyCode} className="block whitespace-nowrap text-base font-bold sm:text-xl">{formatCurrency(group.amount, group.currencyCode, group.locale)}</span>) : formatCurrency(0)}</span>, sub: overdueGroups.length > 0 ? `${formatMoneyGroups(overdueGroups)} ${t("dashboard.overdueSuffix")}` : t("dashboard.noOverdueShort"), icon: Banknote, tone: overdueGroups.length > 0 ? "text-destructive" : "text-foreground" },
    { label: t("dashboard.openTickets"), value: openTicketsCount, sub: urgentTicketsCount > 0 ? `${urgentTicketsCount} ${t("dashboard.urgentSuffix")}` : "—", icon: Wrench, tone: urgentTicketsCount > 0 ? "text-destructive" : "text-foreground" },
  ];

  // Upcoming operations (next 30 days)
  const upcomingOps = [
    ...upcomingMoveIns.filter(l => l.moveInScheduledDate! <= addCalendarDaysISO(todayForLease(l), 30)).map(l => ({ type: "move-in" as const, lease: l, date: l.moveInScheduledDate! })),
    ...upcomingMoveOuts.filter(l => l.moveOutScheduledDate! <= addCalendarDaysISO(todayForLease(l), 30)).map(l => ({ type: "move-out" as const, lease: l, date: l.moveOutScheduledDate! })),
    ...upcomingLeaseStarts.map(l => ({ type: "lease-start" as const, lease: l, date: l.startDate })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="page-shell">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
        <h1 className="page-title">{t("dashboard.title")}</h1>
        <p className="mt-1 text-xs text-muted-foreground">{t("dashboard.currentPosition")}</p>
        </div>
        {canWrite && <Button size="sm" onClick={() => setAddLeaseOpen(true)}><Plus />{t("leases.add")}</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
        {kpis.map(k => (
          <div key={k.label} className="dashboard-metric">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                  <p className="mt-3 break-words text-2xl font-bold tabular-nums text-foreground">{k.value}</p>
                  <p className={cn("mt-2 text-xs", k.tone === "text-destructive" ? "text-destructive" : "text-muted-foreground")}>{k.sub}</p>
                </div>
                <k.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
          </div>
        ))}
      </div>

      <DashboardOverview currentMonth={thisMonth} occupancyRate={occupancyRate} occupied={leasedUnits} vacant={vacant} reserved={occupancyCounts.reserved} unavailable={occupancyCounts.unavailable + occupancyCounts.archived} />

      <DebtReport compact />

      {/* Upcoming Operations */}
      {upcomingOps.length > 0 && (
        <DashboardSection title={t("dashboard.upcomingOps")} icon={Truck} iconClassName="text-primary">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.type")}</TableHead>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.tenant")}</TableHead>
                  <TableHead className="text-xs">{t("table.property")}</TableHead>
                  <TableHead className="text-xs">{t("table.date")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {upcomingOps.map(op => {
                  const tenant = tenants.find(tn => tn.id === op.lease.primaryTenantId);
                  const prop = properties.find(p => p.id === op.lease.propertyId);
                  return (
                    <TableRow key={`${op.type}-${op.lease.id}`}>
                      <TableCell className="text-sm font-medium">
                        {t(op.type === "move-in" ? "detail.moveIn" : op.type === "move-out" ? "detail.moveOut" : "dashboard.leaseStart")}
                      </TableCell>
                      <TableCell className="font-mono text-xs"><Link to={`/leases/${op.lease.id}`} className="hover:underline text-foreground">{op.lease.leaseReference}</Link></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{tenant ? getTenantFullName(tenant) : "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-xs font-medium text-foreground">{formatDate(op.date, prop?.locale)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
        </DashboardSection>
      )}

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(15rem,1fr)]">
        <DashboardSection title={t("dashboard.overdueTenants")} icon={AlertTriangle} iconClassName="text-destructive" action={<Link to="/payments?overdue=1" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline">{t("dashboard.viewAll")}<ArrowUpRight className="h-3 w-3" /></Link>}>
          {overdueTenants.length ? <ul className="divide-y border-t">{overdueTenants.slice(0, 5).map(({ key, tenant, overdueGroups, disputedGroups, lease }) => <li key={key} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary" aria-hidden="true">{tenant ? getTenantFullName(tenant).split(/\s+/).slice(0, 2).map(name => name[0]).join("") : "?"}</span>
            <div className="min-w-0 flex-1 text-xs font-semibold">
              {tenant ? <Link to={`/tenants/${tenant.id}`} className="block truncate hover:text-primary">{getTenantFullName(tenant)}</Link> : t("reports.noDebtor")}
              {lease && <Link to={`/leases/${lease.id}`} className="mt-1 block truncate text-[11px] font-normal text-muted-foreground hover:text-primary">{lease.leaseReference}</Link>}
            </div>
            <StatusBadge status="overdue" /><div className="ml-auto min-w-20 text-right text-xs font-semibold tabular-nums">{formatMoneyGroups(overdueGroups)}
              {!!disputedGroups.length && <div className="font-normal text-muted-foreground">{t("reports.disputedOfTotal")}: {formatMoneyGroups(disputedGroups)}</div>}
            </div>
          </li>)}</ul> : <p className="border-t px-5 py-10 text-center text-sm text-muted-foreground">{t("dashboard.noOverdueShort")}</p>}
        </DashboardSection>
        <Card className="min-w-0"><CardHeader className="px-5 pb-2 pt-5"><CardTitle className="text-sm">{t("dashboard.portfolioFollowUp")}</CardTitle></CardHeader><CardContent className="px-5 pb-2"><dl className="divide-y">
          {[
            { label: t("dashboard.activeLeases"), value: activeLeases.length, href: "/leases?followUp=active" },
            { label: t("dashboard.leasesEndingSoon90"), value: leasesEndingSoon.length, href: "/leases?followUp=ending" },
            { label: t("dashboard.leasesUnderNotice"), value: leasesUnderNotice.length, href: "/leases?followUp=notice" },
            { label: t("dashboard.guaranteeIssues"), value: pendingGuarantees.length + incompleteGuarantees.length, href: "/reports?tab=deposits&issues=1" },
            { label: t("dashboard.openTickets"), value: openTicketsCount, href: "/maintenance?open=1" },
          ].map(item => <div key={item.label} className="relative flex items-center justify-between gap-4 py-3.5 text-sm"><dt><Link to={item.href} className="text-muted-foreground after:absolute after:inset-0 hover:text-primary">{item.label}</Link></dt><dd className="shrink-0 font-semibold tabular-nums">{item.value}</dd></div>)}
        </dl></CardContent></Card>
      </div>

      {/* Unmatched Receipts */}
      {unmatchedReceipts.length > 0 && (
        <DashboardSection title={t("dashboard.unmatchedReceipts")} icon={ArrowRightLeft} iconClassName="text-warning">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.date")}</TableHead>
                  <TableHead className="text-xs">{t("table.payer")}</TableHead>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs text-right">{t("table.received")}</TableHead>
                  <TableHead className="text-xs text-right">{t("dashboard.unmatched")}</TableHead>
                  <TableHead className="text-xs">{t("filter.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unmatchedReceipts.map(cr => (
                  <TableRow key={cr.id}>
                    <TableCell className="text-xs text-muted-foreground">{formatDate(cr.paymentDate)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{cr.payerName ?? "—"}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{cr.reference ?? "—"}</TableCell>
                    <TableCell className="text-right text-sm font-medium">{formatCurrency(cr.amountReceived, cr.currencyCode)}</TableCell>
                    <TableCell className="text-right text-sm font-bold text-warning">{formatCurrency(cr.unmatchedAmount, cr.currencyCode)}</TableCell>
                    <TableCell><StatusBadge status={cr.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
        </DashboardSection>
      )}

      {/* Leases Under Notice */}
      {leasesUnderNotice.length > 0 && (
        <DashboardSection title={t("dashboard.leasesUnderNotice")} icon={Bell} iconClassName="text-warning">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.tenant")}</TableHead>
                  <TableHead className="text-xs">{t("table.property")}</TableHead>
                  <TableHead className="text-xs">{t("table.units")}</TableHead>
                  <TableHead className="text-xs">{t("table.noticeDate")}</TableHead>
                  <TableHead className="text-xs">{t("table.intendedMoveOut")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leasesUnderNotice.map(l => {
                  const tenant = tenants.find(tn => tn.id === l.primaryTenantId);
                  const prop = properties.find(p => p.id === l.propertyId);
                  const unitLabels = leaseUnitAssignments
                    .filter(a => a.leaseId === l.id)
                    .map(a => units.find(u => u.id === a.unitId))
                    .filter((u): u is NonNullable<typeof u> => !!u)
                    .map(u => u.unitCode);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="font-mono text-xs"><Link to={`/leases/${l.id}`} className="hover:underline text-foreground">{l.leaseReference}</Link></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{tenant ? getTenantFullName(tenant) : "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{unitLabels.length > 0 ? unitLabels.join(", ") : "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{l.noticeDate ? formatDate(l.noticeDate, prop?.locale) : "—"}</TableCell>
                      <TableCell className="text-xs text-warning font-medium">{l.intendedMoveOutDate ? formatDate(l.intendedMoveOutDate, prop?.locale) : "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
        </DashboardSection>
      )}

      {/* Returns Pending */}
      {returnsPending.length > 0 && (
        <DashboardSection title={t("dashboard.returnsPending")} icon={Truck} iconClassName="text-warning">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.tenant")}</TableHead>
                  <TableHead className="text-xs">{t("table.property")}</TableHead>
                  <TableHead className="text-xs">{t("table.units")}</TableHead>
                  <TableHead className="text-xs">{t("table.returnStatus")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {returnsPending.map(l => {
                  const tenant = tenants.find(tn => tn.id === l.primaryTenantId);
                  const prop = properties.find(p => p.id === l.propertyId);
                  const unitLabels = leaseUnitAssignments
                    .filter(a => a.leaseId === l.id)
                    .map(a => units.find(u => u.id === a.unitId))
                    .filter((u): u is NonNullable<typeof u> => !!u)
                    .map(u => u.unitCode);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="font-mono text-xs"><Link to={`/leases/${l.id}`} className="hover:underline text-foreground">{l.leaseReference}</Link></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{tenant ? getTenantFullName(tenant) : "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{unitLabels.length > 0 ? unitLabels.join(", ") : "—"}</TableCell>
                      <TableCell><StatusBadge status={l.returnStatus!} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
        </DashboardSection>
      )}

      {/* Pending / Incomplete Guarantees */}
      {(pendingGuarantees.length > 0 || incompleteGuarantees.length > 0) && (
        <DashboardSection title={t("dashboard.guaranteeIssues")} icon={Shield} iconClassName="text-warning">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.tenant")}</TableHead>
                  <TableHead className="text-xs">{t("table.property")}</TableHead>
                  <TableHead className="text-xs">{t("table.units")}</TableHead>
                  <TableHead className="text-xs">{t("table.type")}</TableHead>
                  <TableHead className="text-xs text-right">{t("table.expected")}</TableHead>
                  <TableHead className="text-xs text-right">{t("table.received")}</TableHead>
                  <TableHead className="text-xs">{t("filter.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...pendingGuarantees, ...incompleteGuarantees].map(g => {
                  const lease = leases.find(l => l.id === g.leaseId);
                  const tenant = lease ? tenants.find(tn => tn.id === lease.primaryTenantId) : undefined;
                  const prop = lease ? properties.find(p => p.id === lease.propertyId) : undefined;
                  const unitLabels = lease
                    ? leaseUnitAssignments
                        .filter(a => a.leaseId === lease.id)
                        .map(a => units.find(u => u.id === a.unitId))
                        .filter((u): u is NonNullable<typeof u> => !!u)
                        .map(u => u.unitCode)
                    : [];
                  return (
                    <TableRow key={g.id}>
                      <TableCell className="font-mono text-xs">{lease ? <Link to={`/leases/${lease.id}`} className="hover:underline text-foreground">{lease.leaseReference}</Link> : "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{tenant ? getTenantFullName(tenant) : "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{unitLabels.length > 0 ? unitLabels.join(", ") : "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground capitalize">{g.type.replace(/-/g, " ")}</TableCell>
                      <TableCell className="text-right text-sm font-medium">{formatCurrency(g.expectedAmount, prop?.currencyCode, prop?.locale)}</TableCell>
                      <TableCell className="text-right text-sm text-muted-foreground">{formatCurrency(g.receivedAmount, prop?.currencyCode, prop?.locale)}</TableCell>
                      <TableCell><GuaranteeStatusBadge status={g.status} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
        </DashboardSection>
      )}

      {/* Leases Ending Soon */}
      {leasesEndingSoon.length > 0 && (
        <DashboardSection title={t("dashboard.leasesEndingSoon90")} icon={CalendarClock} iconClassName="text-destructive">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t("table.reference")}</TableHead>
                  <TableHead className="text-xs">{t("table.tenant")}</TableHead>
                  <TableHead className="text-xs">{t("table.property")}</TableHead>
                  <TableHead className="text-xs">{t("table.endDate")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leasesEndingSoon.map(l => {
                  const tenant = tenants.find(tn => tn.id === l.primaryTenantId);
                  const prop = properties.find(p => p.id === l.propertyId);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="font-mono text-xs"><Link to={`/leases/${l.id}`} className="hover:underline text-foreground">{l.leaseReference}</Link></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{tenant ? getTenantFullName(tenant) : "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{prop?.name ?? "—"}</TableCell>
                      <TableCell className="text-xs text-destructive font-medium">{formatDate(l.endDate, prop?.locale)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
        </DashboardSection>
      )}
      {addLeaseOpen && <Suspense fallback={null}><LeaseAddDialog open={addLeaseOpen} onOpenChange={setAddLeaseOpen} /></Suspense>}
    </div>
  );
}
