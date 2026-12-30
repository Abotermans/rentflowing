import { useState, useEffect, useCallback } from "react";
import { canWritePortfolioData } from "./use-portfolio-write-access";
import { usePortfolio } from "@/context/PortfolioContext";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { Loan, LoanInput, Due } from "@/lib/loans/ledger";
import type { LoanChange } from "@/lib/loans/changes";
import type { AssetValue } from "@/lib/loans/value";
import { useBusinessNow } from "./use-business-now";
import { calendarDateISO } from "@/lib/calendarToday";

export function useLoans(withValues = false) {
  const { currentPortfolio } = usePortfolio();
  const id = currentPortfolio?.id;
  const today = calendarDateISO(useBusinessNow(), "Europe/Brussels");
  const [snapshot, setSnapshot] = useState<{
    id: string;
    loans: Loan[];
    failed: boolean;
    missing?: boolean;
    values?: AssetValue[];
  }>();
  const [version, refresh] = useState(0);
  const reload = useCallback(() => {
    setSnapshot(undefined);
    refresh((v) => v + 1);
  }, []);
  useEffect(() => {
    if (!id) return;
    let stale = false;
    async function read() {
      const [{ data, error }, values] = await Promise.all([
        supabase.rpc("loan_ledger", { p_portfolio: id }),
        withValues ? supabase.rpc("asset_value_history", { p_portfolio: id }) : null,
      ]);
      if (!stale)
        setSnapshot({
          id,
          loans: Array.isArray(data) ? (data as unknown as Loan[]) : [],
          values:
            !values?.error && Array.isArray(values?.data)
              ? (values.data as unknown as AssetValue[])
              : undefined,
          failed: !!error || !Array.isArray(data),
          missing: error?.code === "PGRST202" || error?.code === "42883",
        });
    }
    void read().catch(() => {
      if (!stale) setSnapshot({ id, loans: [], failed: true });
    });
    return () => {
      stale = true;
    };
  }, [id, version, withValues]);
  const current = snapshot?.id === id ? snapshot : undefined;
  async function saveValue(value: Omit<AssetValue, "id"> & { id?: string }) {
    if (!id) throw Error("missingPortfolio");
    const { error } = await supabase.rpc("save_asset_value", { p_portfolio: id, p_input: value });
    if (error) throw Error(error.message);
    reload();
  }
  async function save(key: string, revision: number, input: LoanInput | { status: "delete" | "cancelled" }) {
    if (!id) throw new Error("missingPortfolio");
    const { error } = await supabase.rpc("save_loan", {
      p_portfolio: id,
      p_id: key,
      p_revision: revision,
      p_input: input as unknown as Json,
    });
    if (error) throw error;
    reload();
  }
  async function record(
    loan: Loan,
    date: string,
    lines: (Due & { id: string })[] | { id: string }[],
    reverse = false,
  ) {
    if (!id || id !== loan.portfolio_id) throw new Error("missingPortfolio");
    const { error } = await supabase.rpc("record_loan_payment", {
      p_portfolio: id,
      p_id: loan.id,
      p_revision: loan.revision,
      p_date: date,
      p_lines: lines as unknown as Json,
      p_reverse: reverse,
    });
    if (error) throw error;
    reload();
  }
  async function change(
    loan: Loan,
    input: LoanChange | { kind: "close"; date: string } | { kind: "tracking"; date: string; amount: number },
  ) {
    if (!id || id !== loan.portfolio_id) throw new Error("missingPortfolio");
    const { error } = await supabase.rpc("change_loan", {
      p_portfolio: id,
      p_id: loan.id,
      p_revision: loan.revision,
      p_input: input as unknown as Json,
    });
    if (error) throw error;
    reload();
  }
  return {
    loans: current?.loans ?? [],
    values: current?.values,
    saveValue,
    loading: !current,
    failed: current?.failed,
    missing: current?.missing,
    reload,
    today,
    save,
    record,
    change,
    portfolio: currentPortfolio,
    writable: canWritePortfolioData(currentPortfolio?.role),
  };
}

export type LoanStore = ReturnType<typeof useLoans>;
