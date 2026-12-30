import type { Lease } from "@/types";
import { leaseOccupiesOn } from "./leaseAssignments";
import { isLeaseEndingWithinDays } from "./leaseExpiry";

export const leaseViews = {
  active: "dashboard.activeLeases",
  ending: "dashboard.leasesEndingSoon90",
  notice: "dashboard.leasesUnderNotice",
} as const;

export function leaseView(value: string | null) {
  return value === "active" || value === "ending" || value === "notice" ? value : null;
}

export function inLeaseView(lease: Lease, today: string, view: keyof typeof leaseViews) {
  if (!leaseOccupiesOn(lease, today)) return false;
  if (view === "ending") return !lease.noticeGiven && isLeaseEndingWithinDays(lease, today, 90);
  if (view === "notice") return Boolean(lease.noticeGiven);
  return true;
}

export const hasGuaranteeIssue = (status: string) => status === "pending" || status === "incomplete";
export const isOpenTicket = (status: string) => status !== "completed" && status !== "cancelled";
