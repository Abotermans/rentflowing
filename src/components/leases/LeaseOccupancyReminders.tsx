import { AlertTriangle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeaseBanner } from "@/components/shared/LeaseBanner";
import { useSettings } from "@/context/SettingsContext";
import { formatDate } from "@/lib/formatters";
import type { Lease } from "@/types";

type ReminderProps = {
  lease: Lease;
  today: string;
  canWrite: boolean;
  showOccupancyOps: boolean;
};

export function LeaseEndingSoonBanner({
  lease, today, canWrite, showOccupancyOps, onCreateAmendment, onScheduleMoveOut,
}: ReminderProps & { onCreateAmendment: () => void; onScheduleMoveOut: (date: string) => void }) {
  const { t } = useSettings();
  if (lease.lifecycleStage !== "active" || lease.moveOutActualDate || !lease.endDate) return null;
  const toUTC = (iso: string) => {
    const [year, month, day] = iso.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  const days = Math.round((toUTC(lease.endDate) - toUTC(today)) / 86400000);
  if (!Number.isFinite(days) || days > 60) return null;
  const headline = days < 0 ? t("lease.endingSoon.passed")
    : days === 0 ? t("lease.endingSoon.today")
    : days === 1 ? t("lease.endingSoon.tomorrow")
    : t("lease.endingSoon.title").replace("{days}", String(days));
  const showScheduleMoveOut = showOccupancyOps && !lease.noticeGiven && !lease.moveOutScheduledDate;
  return (
    <LeaseBanner tone="warning" icon={Clock} title={headline} actions={canWrite && <>
      <Button size="sm" variant="outline" onClick={onCreateAmendment}>
        {t("lease.endingSoon.suggestAmendment")}
      </Button>
      {showScheduleMoveOut && <Button size="sm" variant="outline" onClick={() => onScheduleMoveOut(lease.endDate!)}>
        {t("lease.endingSoon.suggestMoveOut")}
      </Button>}
    </>} />
  );
}

export function LeaseMoveOutOverdueBanner({
  lease, today, canWrite, showOccupancyOps, locale, onCompleteChecklist, onRecordMoveOut,
}: ReminderProps & { locale: string; onCompleteChecklist: () => void; onRecordMoveOut: () => void }) {
  const { t } = useSettings();
  const scheduled = lease.moveOutScheduledDate;
  if (!showOccupancyOps || !scheduled || scheduled >= today) return null;
  const checklistValues = Object.values(lease.moveOutChecklist);
  const total = checklistValues.length;
  const done = checklistValues.filter(Boolean).length;
  if (done === total) return null;
  return (
    <LeaseBanner tone="warning" icon={AlertTriangle}
      title={t("lease.moveOutOverdue.title").replace("{date}", formatDate(scheduled, locale))}
      description={t("lease.moveOutOverdue.description").replace("{done}", String(done)).replace("{total}", String(total))}
      actions={canWrite && <>
        <Button size="sm" variant="outline" onClick={onCompleteChecklist}>
          {t("lease.moveOutOverdue.completeChecklist")}
        </Button>
        {!lease.moveOutActualDate && <Button size="sm" variant="outline" onClick={onRecordMoveOut}>
          {t("lease.moveOutOverdue.recordMoveOut")}
        </Button>}
      </>} />
  );
}
