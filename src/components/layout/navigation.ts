import { Landmark } from "lucide-react";
import { LayoutDashboard, Building2, DoorOpen, Users, FileText, CreditCard, Wrench, HardHat, BarChart3, type LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/i18n/translations";

export interface NavigationItem {
  titleKey: TranslationKey;
  url: string;
  icon: LucideIcon;
  moduleKey?: string;
}

export const navigationGroups: { titleKey: TranslationKey; items: NavigationItem[] }[] = [
  { titleKey: "nav.overview", items: [
    { titleKey: "nav.dashboard", url: "/", icon: LayoutDashboard },
    { titleKey: "nav.reports", url: "/reports", icon: BarChart3 },
  ] },
  { titleKey: "nav.portfolio", items: [
    { titleKey: "nav.properties", url: "/properties", icon: Building2 },
    { titleKey: "nav.units", url: "/units", icon: DoorOpen },
    { titleKey: "nav.tenants", url: "/tenants", icon: Users },
    { titleKey: "nav.leases", url: "/leases", icon: FileText },
  ] },
  { titleKey: "nav.finance", items: [
    { titleKey: "nav.payments", url: "/payments", icon: CreditCard },
    { titleKey: "nav.loans", url: "/loans", icon: Landmark },
  ] },
  { titleKey: "nav.management", items: [
    { titleKey: "nav.maintenance", url: "/maintenance", icon: Wrench, moduleKey: "maintenance" },
    { titleKey: "nav.vendors", url: "/vendors", icon: HardHat, moduleKey: "vendors" },
  ] },
];
