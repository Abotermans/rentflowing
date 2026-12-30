import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTranslation } from "@/i18n/translations";
import type { TranslationKey } from "@/i18n/translations";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";

const settings = vi.hoisted(() => ({ hidden: new Set<string>() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ t: (key: TranslationKey) => getTranslation("en", key), isModuleHidden: (key: string) => settings.hidden.has(key) }) }));
vi.mock("@/components/layout/PortfolioSwitcher", () => ({ PortfolioSwitcher: () => <button>Switch portfolio</button> }));
vi.mock("@/components/layout/UserMenu", () => ({ UserMenu: () => <button>Account menu</button> }));

describe("grouped application navigation", () => {
  beforeEach(() => settings.hidden.clear());
  it("keeps existing routes and opens the cost subroutes", () => {
    render(<MemoryRouter><SidebarProvider><AppSidebar /></SidebarProvider></MemoryRouter>);
    for (const name of ["Overview", "Portfolio", "Finance", "Management"]) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    fireEvent.click(screen.getByRole("button", { name: "Costs & Taxes" }));
    expect(screen.getByRole("link", { name: "Allocation Rules" })).toHaveAttribute("href", "/costs/rules");
  });
  it("keeps settings reachable when optional management modules are hidden", () => {
    settings.hidden = new Set(["maintenance", "vendors"]);
    render(<MemoryRouter><SidebarProvider><AppSidebar /></SidebarProvider></MemoryRouter>);
    expect(screen.queryByRole("link", { name: "Maintenance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Vendors" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toBeVisible();
  });
  it("expands icon-only navigation when the costs button is clicked", () => {
    render(<MemoryRouter><SidebarProvider defaultOpen={false}><AppSidebar /></SidebarProvider></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Properties" })).toHaveAttribute("href", "/properties");
    expect(screen.getByText("Management")).toHaveClass("group-data-[collapsible=icon]:pointer-events-none");
    expect(screen.getByText("Management")).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(screen.getByRole("button", { name: "Costs & Taxes" }));
    expect(screen.getByRole("link", { name: "Cost Entries" })).toBeVisible();
  });
});
