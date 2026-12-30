import { AlertTriangle, CheckCircle2, CircleDot, Clock, Undo2, type LucideIcon } from "lucide-react";
import type { GuaranteeStatus } from "@/types";
import type { TranslationKey } from "@/i18n/translations";

export const GUARANTEE_DISPLAY: Record<GuaranteeStatus, { icon: LucideIcon; labelKey: TranslationKey; className: string }> = {
  pending: { icon: Clock, labelKey: "guarantee.waiting", className: "text-warning" },
  incomplete: { icon: CircleDot, labelKey: "guarantee.partiallyDeposited", className: "text-warning" },
  active: { icon: CheckCircle2, labelKey: "guarantee.deposited", className: "text-success" },
  released: { icon: Undo2, labelKey: "guarantee.released", className: "text-muted-foreground" },
  "partially-retained": { icon: AlertTriangle, labelKey: "guarantee.partiallyRetained", className: "text-warning" },
};
