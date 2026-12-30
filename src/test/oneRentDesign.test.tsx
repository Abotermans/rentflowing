import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FormField } from "@/components/shared/FormField";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { formatCurrency, formatPercent } from "@/lib/formatters";

describe("OneRent control contracts", () => {
  it("links the label and replaces the hint with the inline error", () => {
    const field = (error?: string) => (
      <FormField label="Reference" required hint="Use the contract number" error={error}>
        <Input />
      </FormField>
    );
    const { rerender } = render(field());
    const input = screen.getByRole("textbox", { name: /Reference/ });
    expect(input).toBeRequired();
    expect(input).toHaveAccessibleDescription("Use the contract number");
    rerender(field("Already used"));
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Already used");
    expect(screen.getByRole("alert")).toHaveTextContent("Already used");
    rerender(field());
    expect(input).toHaveAccessibleDescription("Use the contract number");
  });

  it("keeps section actions outside the disclosure button", () => {
    const edit = vi.fn();
    render(
      <Collapsible>
        <SectionHeader title="Terms"><button onClick={edit}>Edit</button></SectionHeader>
        <CollapsibleContent>Payment schedule</CollapsibleContent>
      </Collapsible>,
    );
    const toggle = screen.getByRole("button", { name: "Terms" });
    expect(toggle.tagName).toBe("BUTTON");
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(edit).toHaveBeenCalledOnce();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Payment schedule")).toBeVisible();
  });

  it("formats ratios once and distinguishes missing values from zero", () => {
    expect(formatPercent(45 / 1000, "fr", 2)).toMatch(/^4,50\s%$/);
    expect(formatPercent(45 / 1000, "en")).toBe("4.5%");
    expect(formatPercent(0.125)).toBe("12.5%");
    expect(formatPercent(0, "en")).toBe("0.0%");
    expect(formatPercent(null, "en")).toBe("—");
    expect(formatCurrency(Infinity)).toBe("—");
  });
});
