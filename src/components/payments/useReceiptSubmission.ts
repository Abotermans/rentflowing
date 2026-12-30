import { useEffect, useRef, useState } from "react";
import type { ReceiptSubmission } from "@/types/receivables";

// A form owns one receipt ID until dismissed. In particular, a lost response
// must not turn the next click into a second payment.
export function useReceiptSubmission(open: boolean) {
  const attempt = useRef<ReceiptSubmission>();
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) attempt.current = undefined;
  }, [open]);

  const submit = async (save: (submission: ReceiptSubmission) => Promise<unknown>) => {
    if (!open || inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    try {
      if (!attempt.current) {
        const allocationIds = new Map<string, string>();
        attempt.current = {
          receiptId: crypto.randomUUID(),
          allocationIdFor(itemId) {
            const id = allocationIds.get(itemId) ?? crypto.randomUUID();
            allocationIds.set(itemId, id);
            return id;
          },
        };
      }
      await save(attempt.current);
      return true;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return { submit, saving };
}
