import { Building2, Settings, Coins, Tags, Settings2, PieChart, ChevronRight, FileText } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { NavLink as RouterNavLink, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import type { TranslationKey } from "@/i18n/translations";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubItem, SidebarMenuSubButton, SidebarHeader, SidebarTrigger, SidebarFooter, useSidebar } from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PortfolioSwitcher } from "./PortfolioSwitcher";
import { UserMenu } from "./UserMenu";
import { navigationGroups } from "./navigation";

const costsChildren: { titleKey: TranslationKey; url: string; icon: typeof FileText }[] = [
  { titleKey: "costs.entries", url: "/costs/entries", icon: FileText },
  { titleKey: "costs.categories", url: "/costs/categories", icon: Tags },
  { titleKey: "costs.allocationRules", url: "/costs/rules", icon: Settings2 },
  { titleKey: "costs.allocations", url: "/costs/allocations", icon: PieChart },
];

export function AppSidebar() {
  const { state, isMobile, setOpenMobile, setOpen } = useSidebar();
  const { t, isModuleHidden } = useSettings();
  const { pathname } = useLocation();
  const collapsed = !isMobile && state === "collapsed";
  const costsActive = pathname.startsWith("/costs");
  const [costsOpen, setCostsOpen] = useState(costsActive);

  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [isMobile, pathname, setOpenMobile]);
  useEffect(() => { if (costsActive) setCostsOpen(true); }, [costsActive]);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-4 px-3 pb-3 pt-0 group-data-[collapsible=icon]:px-2">
        <div className="flex h-14 w-full items-center gap-2">
          {!collapsed && <RouterNavLink to="/" className="flex min-w-0 items-center gap-2.5 px-1 font-bold text-sidebar-foreground">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"><Building2 className="h-4 w-4" /></span>
            <span className="truncate text-lg">{t("common.appName")}</span>
          </RouterNavLink>}
          <SidebarTrigger label={t("sidebar.toggle")} title={t("sidebar.toggle")} className="ml-auto shrink-0 text-muted-foreground" />
        </div>
        <PortfolioSwitcher collapsed={collapsed} />
      </SidebarHeader>
      <SidebarContent className="gap-1 px-1 pb-2">
        {navigationGroups.map(group => {
          const visibleItems = group.items.filter(item => !item.moduleKey || !isModuleHidden(item.moduleKey));
          if (!visibleItems.length && group.titleKey !== "nav.management") return null;
          return <SidebarGroup key={group.titleKey} className="py-0">
            <SidebarGroupLabel aria-hidden={collapsed} className="h-7 text-[11px] font-medium text-muted-foreground group-data-[collapsible=icon]:pointer-events-none">{t(group.titleKey)}</SidebarGroupLabel>
            <SidebarGroupContent><SidebarMenu className="gap-1">
              {visibleItems.map(item => <SidebarMenuItem key={item.url}>
                <SidebarMenuButton asChild tooltip={t(item.titleKey)} className="h-9 text-[13px]">
                  <NavLink to={item.url} aria-label={t(item.titleKey)} end={item.url === "/"} className="hover:bg-muted" activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-semibold">
                    <item.icon className="h-4 w-4" />{!collapsed && <span>{t(item.titleKey)}</span>}
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>)}
              {group.titleKey === "nav.finance" && <Collapsible open={!collapsed && costsOpen} onOpenChange={next => { setCostsOpen(next); if (next && collapsed) setOpen(true); }} className="group/collapsible">
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton aria-label={t("nav.costs")} tooltip={t("nav.costs")} className={`h-9 text-[13px] ${costsActive ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold" : ""}`}>
                      <Coins className="h-4 w-4" />{!collapsed && <><span>{t("nav.costs")}</span><ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform group-data-[state=open]/collapsible:rotate-90" /></>}
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent><SidebarMenuSub>
                    {costsChildren.map(child => <SidebarMenuSubItem key={child.url}>
                      <SidebarMenuSubButton asChild isActive={pathname === child.url}><RouterNavLink to={child.url}><child.icon className="h-3.5 w-3.5" /><span>{t(child.titleKey)}</span></RouterNavLink></SidebarMenuSubButton>
                    </SidebarMenuSubItem>)}
                  </SidebarMenuSub></CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>}
              {group.titleKey === "nav.management" && <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip={t("nav.settings")} className="h-9 text-[13px]"><NavLink to="/settings" aria-label={t("nav.settings")} activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-semibold"><Settings className="h-4 w-4" />{!collapsed && <span>{t("nav.settings")}</span>}</NavLink></SidebarMenuButton>
              </SidebarMenuItem>}
            </SidebarMenu></SidebarGroupContent>
          </SidebarGroup>;
        })}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2"><UserMenu expanded={!collapsed} /></SidebarFooter>
    </Sidebar>
  );
}
