import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));
import { Sidebar, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

describe("mobile sidebar accessibility", () => {
  it("gives the navigation sheet an accessible title without a missing-description warning", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      render(<SidebarProvider><SidebarTrigger label="Open menu" /><Sidebar><a href="/leases">Leases</a></Sidebar></SidebarProvider>);
      fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
      expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
      expect(errors).not.toHaveBeenCalled();
      expect(warnings).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
      warnings.mockRestore();
    }
  });
});
