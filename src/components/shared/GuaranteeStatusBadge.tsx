import { StatusBadge } from "./StatusBadge";
import { GUARANTEE_DISPLAY } from "@/lib/guaranteeStatus";
import type { GuaranteeStatus } from "@/types";

export function GuaranteeStatusBadge({ status }: { status: GuaranteeStatus | "none" }) {
  return <StatusBadge status={status} labelKey={status === "none" ? "status.none" : GUARANTEE_DISPLAY[status].labelKey} />;
}
