import { AlertTriangle } from "lucide-react";
import { useAppData } from "@/context/AppContext";
import { useSettings } from "@/context/SettingsContext";
import { formatCurrency } from "@/lib/formatters";
import { getLeaseClosureReceivablesToReview } from "@/lib/leaseReceivables";
import type { Lease } from "@/types";

export function LeaseClosureWarnings({ lease, endDate, context = "closure" }: {
  lease: Lease;
  endDate: string;
  context?: "closure" | "moveOut";
}) {
  const { t } = useSettings();
  const { properties, getGuaranteeByLease, getReceivableItemsByLease, allocations } = useAppData();
  if (!endDate) return null;
  const review = getLeaseClosureReceivablesToReview(getReceivableItemsByLease(lease.id), lease.id, endDate,
    new Set(allocations.map(a => a.receivableItemId)));
  const prefix = context === "moveOut" ? "lease.moveOut" : "lease.closure";
  const guarantee = getGuaranteeByLease(lease.id);
  const messages: string[] = [];
  if (context === "closure" && guarantee && ["active", "pending", "incomplete"].includes(guarantee.status)) {
    const property = properties.find(p => p.id === lease.propertyId);
    const shortfall = guarantee.expectedAmount - guarantee.receivedAmount;
    messages.push(shortfall > 0 && property
      ? t("lease.closure.shortfall").replace("{amount}", formatCurrency(shortfall, property.currencyCode, property.locale))
      : t("lease.closure.guarantee"));
  }
  if (review.crossingCycles.length) {
    messages.push(t(`${prefix}.crossingCycleWarning`).replace("{count}", String(review.crossingCycles.length)));
  }
  if (review.unknownCycleEnds.length) {
    messages.push(t(`${prefix}.unknownCycleEndWarning`).replace("{count}", String(review.unknownCycleEnds.length)));
  }
  if (review.protectedFuture.length) {
    messages.push(t(`${prefix}.protectedFutureWarning`).replace("{count}", String(review.protectedFuture.length)));
  }
  if (!messages.length) return null;
  return (
    <div role="alert" className="flex gap-2 rounded-md border border-warning/30 bg-warning/5 p-3 text-sm">
      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <div className="space-y-1">{messages.map(message => <p key={message}>{message}</p>)}</div>
    </div>
  );
}
