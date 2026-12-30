import { Badge } from "@/components/ui/badge";
import type { ReactNode } from "react";
import { useSettings } from "@/context/SettingsContext";
import type { TranslationKey } from "@/i18n/translations";

type StatusType = "active" | "inactive" | "occupied" | "vacant" | "reserved" | "unavailable" | "archived" | "draft" | "pending-signature" | "signed" | "ended" | "terminated" | "former" | "applicant" | "due" | "paid" | "partially-paid" | "overdue" | "pending" | "incomplete" | "released" | "partially-retained" | "under-notice" | "overdue-end" | "in-review" | "completed" | "scheduled" | "not-scheduled" | "open" | "assigned" | "in-progress" | "cancelled" | "closed" | "low" | "medium" | "high" | "urgent" | "none" | "fully-consumed" | "disputed" | "written-off" | "imported" | "unmatched" | "partially-matched" | "matched" | "exception" | "reversed" | "refunded" | "owner-only" | "tenant-recoverable" | "partially-recoverable" | "informational" | "move-in-pending" | "move-out-scheduled" | "available-soon" | "not-applicable";

export type StatusTone = "success" | "warning" | "danger" | "info" | "sent" | "neutral";

export function StatusPill({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <Badge variant="outline" className="status-pill gap-1 max-w-full px-2 font-semibold sm:whitespace-nowrap" data-tone={tone}>
      {children}
    </Badge>
  );
}

const statusTones: Record<StatusType, StatusTone> = {
  active: "success",
  occupied: "success",
  vacant: "warning",
  reserved: "info",
  unavailable: "neutral",
  archived: "neutral",
  inactive: "neutral",
  draft: "neutral",
  "pending-signature": "warning",
  signed: "info",
  ended: "neutral",
  terminated: "danger",
  former: "neutral",
  applicant: "info",
  due: "info",
  paid: "success",
  "partially-paid": "warning",
  overdue: "danger",
  pending: "warning",
  incomplete: "warning",
  released: "neutral",
  "partially-retained": "danger",
  "under-notice": "warning",
  "overdue-end": "danger",
  "in-review": "warning",
  completed: "success",
  scheduled: "info",
  "not-scheduled": "neutral",
  open: "warning",
  assigned: "info",
  "in-progress": "warning",
  cancelled: "neutral",
  closed: "neutral",
  low: "neutral",
  medium: "info",
  high: "warning",
  urgent: "danger",
  "fully-consumed": "success",
  none: "neutral",
  disputed: "danger",
  "written-off": "neutral",
  imported: "info",
  unmatched: "warning",
  "partially-matched": "warning",
  matched: "success",
  exception: "danger",
  reversed: "neutral",
  refunded: "neutral",
  "owner-only": "danger",
  "tenant-recoverable": "success",
  "partially-recoverable": "warning",
  informational: "neutral",
  "move-in-pending": "info",
  "move-out-scheduled": "warning",
  "available-soon": "success",
  "not-applicable": "neutral",
};

const STATUS_KEYS: Record<StatusType, TranslationKey> = {
  active: "status.active",
  inactive: "status.inactive",
  occupied: "status.occupied",
  vacant: "status.vacant",
  reserved: "status.reserved",
  unavailable: "status.unavailable",
  archived: "status.archived",
  draft: "status.draft",
  "pending-signature": "status.pendingSignature",
  signed: "status.signed",
  ended: "status.ended",
  terminated: "status.terminated",
  former: "status.former",
  applicant: "status.applicant",
  due: "status.due",
  paid: "status.paid",
  "partially-paid": "status.partiallyPaid",
  overdue: "status.overdue",
  pending: "status.pending",
  incomplete: "status.incomplete",
  released: "status.released",
  "partially-retained": "status.partiallyRetained",
  "under-notice": "status.underNotice",
  "overdue-end": "status.overdueEnd",
  "in-review": "status.inReview",
  completed: "status.completed",
  scheduled: "status.scheduled",
  "not-scheduled": "status.notScheduled",
  open: "status.open",
  assigned: "status.assigned",
  "in-progress": "status.inProgress",
  cancelled: "status.cancelled",
  closed: "status.closed",
  low: "status.low",
  medium: "status.medium",
  high: "status.high",
  urgent: "status.urgent",
  "fully-consumed": "status.fullyConsumed",
  none: "status.none",
  disputed: "status.disputed",
  "written-off": "status.writtenOff",
  imported: "status.imported",
  unmatched: "status.unmatched",
  "partially-matched": "status.partiallyMatched",
  matched: "status.matched",
  exception: "status.exception",
  reversed: "status.reversed",
  refunded: "status.refunded",
  "owner-only": "status.ownerOnly",
  "tenant-recoverable": "status.tenantRecoverable",
  "partially-recoverable": "status.partiallyRecoverable",
  informational: "status.informational",
  "move-in-pending": "status.moveInPending",
  "move-out-scheduled": "status.moveOutScheduled",
  "available-soon": "status.availableSoon",
  "not-applicable": "status.none",
};

export function StatusBadge({ status, labelKey }: { status: StatusType; labelKey?: TranslationKey }) {
  const { t } = useSettings();
  return (
    <StatusPill tone={statusTones[status]}>
      {t(labelKey ?? STATUS_KEYS[status])}
    </StatusPill>
  );
}
