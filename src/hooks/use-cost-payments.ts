import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { CostPayment } from "@/lib/loans/cash";

export function useCostPayments(portfolio?: string) {
  const [snapshot, setSnapshot] = useState<{ id: string; data: CostPayment[] | null }>();
  const [version, set] = useState(0);
  useEffect(() => {
    if (!portfolio) return;
    let stale = false;
    async function load() {
      const { data, error } = await supabase.rpc("cost_cash_history", { p_portfolio: portfolio });
      if (!stale)
        setSnapshot({
          id: portfolio!,
          data: error || !Array.isArray(data) ? null : (data as unknown as CostPayment[]),
        });
    }
    void load().catch(() => {
      if (!stale) setSnapshot({ id: portfolio, data: null });
    });
    return () => {
      stale = true;
    };
  }, [portfolio, version]);
  const reload = () => {
    setSnapshot(undefined);
    set((v) => v + 1);
  };
  return { payments: snapshot?.id === portfolio ? snapshot?.data : undefined, reload };
}
