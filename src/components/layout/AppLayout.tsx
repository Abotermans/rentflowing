import { LoadingState, LoadError } from "@/components/shared/PageState";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { Search, ChevronRight, Building2, DoorOpen, Users, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/context/SettingsContext";
import { navigationGroups } from "./navigation";
import { useAppData } from "@/context/AppContext";
import { usePortfolio } from "@/context/PortfolioContext";
import { useEffect, useMemo, useState } from "react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { searchRecords } from "@/lib/recordSearch";
import { getTenantFullName } from "@/types";

export function AppLayout() {
  const { t } = useSettings();
  const { loading, loadError, retryLoad, properties, units, tenants, leases, vendors, tickets } = useAppData();
  const { currentPortfolio, loading: portfolioLoading, error: portfolioError, refresh: refreshPortfolios } = usePortfolio();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const route = navigationGroups.flatMap(group => group.items).find(item => item.url === "/" ? pathname === "/" : pathname === item.url || pathname.startsWith(`${item.url}/`));
  const routeTitle = route ? t(route.titleKey) : pathname.startsWith("/costs") ? t("nav.costs") : pathname === "/profile" ? t("userMenu.profile") : t("nav.settings");
  const recordId = pathname.split("/")[2];
  const recordLabel = route?.url === "/properties" ? properties.find(p => p.id === recordId)?.name
    : route?.url === "/units" ? units.find(u => u.id === recordId)?.unitCode
    : route?.url === "/leases" ? leases.find(l => l.id === recordId)?.leaseReference
    : route?.url === "/vendors" ? vendors?.find(v => v.id === recordId)?.vendorName
    : route?.url === "/maintenance" ? tickets?.find(ticket => ticket.id === recordId)?.title
    : route?.url === "/tenants" ? (() => { const tenant = tenants.find(tn => tn.id === recordId); return tenant ? getTenantFullName(tenant) : undefined; })() : undefined;
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const groupedSearchItems = useMemo(() => {
    if (!searchOpen) return [];
    const propertyNames = new Map(properties.map(p => [p.id, p.name]));
    const tenantNames = new Map(tenants.map(tn => [tn.id, getTenantFullName(tn)]));
    return [
      { title: t("nav.properties"), icon: Building2, records: properties.map(p => ({
        href: `/properties/${p.id}`, label: p.name, context: [p.referenceCode, p.city].filter(Boolean).join(" · "), keywords: p.address1,
      })) },
      { title: t("nav.units"), icon: DoorOpen, records: units.map(u => ({
        href: `/units/${u.id}`, label: u.unitCode, context: [u.unitLabel, propertyNames.get(u.propertyId)].filter(Boolean).join(" · "),
      })) },
      { title: t("nav.tenants"), icon: Users, records: tenants.map(tn => ({
        href: `/tenants/${tn.id}`, label: getTenantFullName(tn), context: tn.email || tn.phone, keywords: tn.phone,
      })) },
      { title: t("nav.leases"), icon: FileText, records: leases.map(l => ({
        href: `/leases/${l.id}`, label: l.leaseReference, context: [tenantNames.get(l.primaryTenantId), propertyNames.get(l.propertyId)].filter(Boolean).join(" · "),
      })) },
    ].map(({ records, ...group }) => ({ ...group, items: searchRecords(records, query) }))
      .filter(group => group.items.length);
  }, [searchOpen, properties, units, tenants, leases, query, t]);

  const goToResult = (href: string) => {
    setSearchOpen(false);
    navigate(href);
  };

  return (
    <SidebarProvider>
      <div className="workspace flex min-h-screen w-full">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 sm:px-7">
            <SidebarTrigger label={t("sidebar.toggle")} className="md:hidden" />
            <nav aria-label={t("nav.breadcrumb")} className="flex min-w-0 flex-1 items-center gap-2 text-xs">
              <span className="hidden max-w-40 truncate text-muted-foreground lg:block">{currentPortfolio?.name ?? t("common.appName")}</span>
              <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground lg:block" />
              {recordLabel && route ? <><Link to={route.url} className="shrink-0 text-muted-foreground hover:text-primary">{routeTitle}</Link><ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span aria-current="page" className="truncate font-semibold">{recordLabel}</span></> : <span aria-current="page" className="truncate font-semibold">{routeTitle}</span>}
            </nav>
            <Button variant="outline" size="sm" aria-label={t("list.portfolioSearch")} onClick={() => { setQuery(""); setSearchOpen(true); }} className="shrink-0 gap-2 px-2.5 text-muted-foreground shadow-none"><Search className="h-3.5 w-3.5" /><span className="hidden max-w-44 truncate sm:inline">{t("list.portfolioSearch")}</span></Button>
          </header>
          <main id="main-content" className="min-w-0 flex-1 p-4 sm:px-7 sm:py-6">
            {portfolioLoading || loading ? (
              <LoadingState />
            ) : portfolioError || loadError ? (
              <LoadError title={t("common.portfolioLoadFailed")} detail={portfolioError ?? loadError}
                retry={() => { if (portfolioError) void refreshPortfolios().catch(() => {}); else retryLoad(); }} />
            ) : (
              <Outlet />
            )}
          </main>
        </div>
      </div>
      <CommandDialog title={t("list.portfolioSearch")} shouldFilter={false} open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput className="pr-10" value={query} onValueChange={setQuery} placeholder={t("list.searchHint")} />
        <CommandList className="max-h-[min(55dvh,26rem)]">
          <CommandEmpty>{t("common.noMatchingRecords")}</CommandEmpty>
          {groupedSearchItems.map(({ title, items, icon: Icon }) => (
            <CommandGroup key={title} heading={title}>
              {items.map(item => (
                <CommandItem key={item.href} value={item.href} className="cursor-pointer gap-3" onSelect={() => goToResult(item.href)}>
                  <Icon aria-hidden className="shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium">{item.label}</p>
                    {item.context && <p className="break-words text-xs text-muted-foreground">{item.context}</p>}
                  </div>
                  <ChevronRight className="shrink-0 text-muted-foreground" />
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </SidebarProvider>
  );
}
