import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { computeGuaranteeStatus, type GuaranteeStatus } from "@/types";
import { getTranslation } from "@/i18n/translations";
import { GUARANTEE_DISPLAY } from "@/lib/guaranteeStatus";

vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ t: (key: Parameters<typeof getTranslation>[1]) => getTranslation("fr", key) }),
}));
import { GuaranteeStatusBadge } from "@/components/shared/GuaranteeStatusBadge";
import { StatusBadge } from "@/components/shared/StatusBadge";

describe("guarantee deposit progress", () => {
  it.each<[number, number, GuaranteeStatus]>([
    [1100, 0, "pending"], [1100, 550, "incomplete"],
    [1100, 1099.99, "incomplete"], [1100, 1100, "active"], [1100, 1200, "active"],
  ])("derives the status for expected %s and received %s", (expectedAmount, receivedAmount, expected) => {
    expect(computeGuaranteeStatus({ expectedAmount, receivedAmount, releaseDate: null, retentionAmount: null })).toBe(expected);
  });

  it.each<[number | null, GuaranteeStatus]>([[null, "released"], [100, "partially-retained"]])(
    "keeps the release state ahead of partial funding (%s retained)", (retentionAmount, expected) => {
      expect(computeGuaranteeStatus({ expectedAmount: 1100, receivedAmount: 550,
        releaseDate: "2026-11-19", retentionAmount })).toBe(expected);
    },
  );

  it.each<[GuaranteeStatus | "none", string]>([
    ["pending", "En attente"], ["incomplete", "Partiellement déposé"], ["active", "Déposé"],
    ["released", "Restitué"], ["partially-retained", "Partiellement retenu"], ["none", "Aucun"],
  ])("labels the %s guarantee consistently", (status, label) => {
    render(<GuaranteeStatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("distinguishes a partial deposit from waiting without changing unrelated active statuses", () => {
    expect(GUARANTEE_DISPLAY.incomplete.icon).not.toBe(GUARANTEE_DISPLAY.pending.icon);
    expect(getTranslation("en", GUARANTEE_DISPLAY.incomplete.labelKey)).toBe("Partially deposited");
    render(<><GuaranteeStatusBadge status="incomplete" /><StatusBadge status="active" /></>);
    expect(screen.getByText("Partiellement déposé")).toHaveAttribute("data-tone", "warning");
    expect(screen.getByText("Actif")).toBeInTheDocument();
  });
});
