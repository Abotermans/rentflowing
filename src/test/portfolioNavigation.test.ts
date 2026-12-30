import { describe, expect, it } from "vitest";
import { matchesRecord, searchRecords } from "@/lib/recordSearch";
import { hasGuaranteeIssue, inLeaseView, isOpenTicket, leaseView } from "@/lib/portfolioFollowUp";
import type { Lease } from "@/types";

describe("portfolio navigation", () => {
  it("searches beyond the initial preview and prioritizes exact references", () => {
    const records = Array.from({ length: 49 }, (_, i) => ({ href: "/units/" + i, label: "PAR-1" + i }));
    const last = { href: "/units/last", label: "PAR-1", context: "Résidence Louise" };
    expect(searchRecords([...records, last], "par-1")[0]).toBe(last);
    expect(searchRecords([...records, last], " louise   residence  ")).toEqual([last]);
    expect(searchRecords(records, "PAR-148")).toEqual([records[48]]);
    expect(matchesRecord("dupont sophie", undefined, "Sophie Dupont")).toBe(true);
    expect(matchesRecord("dupont sophie", "Sophie", null)).toBe(false);
  });

  it("keeps the active, ending and under-notice subsets distinct", () => {
    const lease = { lifecycleStage: "active", startDate: "2026-03-01", endDate: "2027-01-01" } as Lease;
    const day = "2026-12-01";
    expect(inLeaseView(lease, day, "ending")).toBe(true);
    const notice = { ...lease, noticeGiven: true };
    expect(inLeaseView(notice, day, "ending")).toBe(false);
    expect(inLeaseView(notice, day, "notice")).toBe(true);
    expect(inLeaseView(notice, day, "active")).toBe(true);
    expect(inLeaseView(notice, "2027-01-02", "notice")).toBe(false);
    expect(inLeaseView({ ...lease, lifecycleStage: "draft" }, day, "active")).toBe(false);
    expect(leaseView("unknown")).toBeNull();
  });

  it("matches the two actionable guarantee statuses and excludes closed tickets", () => {
    expect(["pending", "incomplete", "active", "released"].filter(hasGuaranteeIssue)).toEqual(["pending", "incomplete"]);
    expect(["completed", "cancelled", "in-progress"].filter(isOpenTicket)).toEqual(["in-progress"]);
  });
});
