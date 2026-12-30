import type { LeaseAmendment } from "../types/amendments.ts";

type OrderKey = Pick<LeaseAmendment, "effectiveDate" | "amendmentNumber" | "id">;

/** Matches the ledger order, including amendments effective on the same day. */
export function compareAmendments(a: OrderKey, b: OrderKey) {
  return a.effectiveDate.localeCompare(b.effectiveDate)
    || a.amendmentNumber - b.amendmentNumber
    || a.id.localeCompare(b.id);
}
