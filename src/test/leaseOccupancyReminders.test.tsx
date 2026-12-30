import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Lease } from "@/types";

vi.mock("@/context/SettingsContext", async () => {
  const { getTranslation } = await vi.importActual<typeof import("@/i18n/translations")>("@/i18n/translations");
  return { useSettings: () => ({ t: (key: Parameters<typeof getTranslation>[1]) => getTranslation("fr", key) }) };
});

import { LeaseEndingSoonBanner, LeaseMoveOutOverdueBanner } from "@/components/leases/LeaseOccupancyReminders";

const lease = {
  lifecycleStage: "active", endDate: "2026-12-01", noticeGiven: false,
  moveOutActualDate: null, moveOutScheduledDate: null,
  moveOutChecklist: { noticeConfirmed: false, moveOutDateConfirmed: false,
    keysReturned: false, moveOutMeterReadingCaptured: false,
    balanceReviewed: false, guaranteeReviewCompleted: false },
} as Lease;
const base = { lease, today: "2026-11-20", canWrite: true, showOccupancyOps: false };

describe("lease occupancy reminder settings", () => {
  it("keeps the contractual end warning and amendment action, but not move-out when disabled", () => {
    const amend = vi.fn();
    render(<LeaseEndingSoonBanner {...base} onCreateAmendment={amend} onScheduleMoveOut={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("11 jours");
    expect(screen.getByRole("alert")).toHaveClass("text-warning-ink");
    expect(screen.queryByRole("button", { name: "Planifier le départ" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Créer un avenant" }));
    expect(amend).toHaveBeenCalledOnce();
  });

  it("offers scheduling with the contractual end date when occupancy operations are enabled", () => {
    const schedule = vi.fn();
    render(<LeaseEndingSoonBanner {...base} showOccupancyOps onCreateAmendment={vi.fn()} onScheduleMoveOut={schedule} />);
    fireEvent.click(screen.getByRole("button", { name: "Planifier le départ" }));
    expect(schedule).toHaveBeenCalledExactlyOnceWith("2026-12-01");
  });

  it.each([{ noticeGiven: true }, { moveOutScheduledDate: "2026-12-01" }])(
    "does not offer a second move-out plan for %j", changes => {
      render(<LeaseEndingSoonBanner {...base} lease={{ ...lease, ...changes }} showOccupancyOps
        onCreateAmendment={vi.fn()} onScheduleMoveOut={vi.fn()} />);
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Planifier le départ" })).not.toBeInTheDocument();
    },
  );

  it.each([{ lifecycleStage: "ended" as const }, { moveOutActualDate: "2026-11-19" }, { endDate: null }, { endDate: "2027-01-20" }])(
    "does not show irrelevant end reminders for %j", changes => {
      render(<LeaseEndingSoonBanner {...base} lease={{ ...lease, ...changes }} showOccupancyOps
        onCreateAmendment={vi.fn()} onScheduleMoveOut={vi.fn()} />);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it("does not reveal a stale move-out checklist warning when occupancy operations are disabled", () => {
    render(<LeaseMoveOutOverdueBanner {...base} lease={{ ...lease, moveOutScheduledDate: "2026-11-19" }}
      locale="fr-BE" onCompleteChecklist={vi.fn()} onRecordMoveOut={vi.fn()} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers working overdue checklist actions only when enabled", () => {
    const checklist = vi.fn();
    const record = vi.fn();
    render(<LeaseMoveOutOverdueBanner {...base} showOccupancyOps
      lease={{ ...lease, moveOutScheduledDate: "2026-11-19" }} locale="fr-BE"
      onCompleteChecklist={checklist} onRecordMoveOut={record} />);
    expect(screen.getByRole("alert")).toHaveTextContent("19/11/2026");
    expect(screen.getByRole("alert")).toHaveTextContent("0/6");
    fireEvent.click(screen.getByRole("button", { name: "Compléter la check-list" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le départ" }));
    expect(checklist).toHaveBeenCalledOnce();
    expect(record).toHaveBeenCalledOnce();
  });

  it("keeps both reminders read-only for a viewer", () => {
    const current = { ...base, canWrite: false, showOccupancyOps: true,
      lease: { ...lease, moveOutScheduledDate: "2026-11-19" } };
    render(<>
      <LeaseEndingSoonBanner {...current} onCreateAmendment={vi.fn()} onScheduleMoveOut={vi.fn()} />
      <LeaseMoveOutOverdueBanner {...current} locale="fr-BE" onCompleteChecklist={vi.fn()} onRecordMoveOut={vi.fn()} />
    </>);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each(["2026-11-20", "2026-11-21"])("does not flag a departure scheduled on %s as overdue", scheduled => {
    render(<LeaseMoveOutOverdueBanner {...base} showOccupancyOps
      lease={{ ...lease, moveOutScheduledDate: scheduled }} locale="fr-BE"
      onCompleteChecklist={vi.fn()} onRecordMoveOut={vi.fn()} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not ask for a completed checklist again", () => {
    render(<LeaseMoveOutOverdueBanner {...base} showOccupancyOps locale="fr-BE"
      lease={{ ...lease, moveOutScheduledDate: "2026-11-19", moveOutChecklist: {
        noticeConfirmed: true, moveOutDateConfirmed: true, keysReturned: true,
        moveOutMeterReadingCaptured: true, balanceReviewed: true, guaranteeReviewCompleted: true,
      } }} onCompleteChecklist={vi.fn()} onRecordMoveOut={vi.fn()} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
