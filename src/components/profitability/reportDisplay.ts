import { useMemo, useState } from "react";
import { allTimePeriod, defaultPeriod, ytdPeriod } from "@/lib/profitability";

export const presets = ["ytd", "12m", "all"] as const;
export function useReportPeriod(today: string) {
  const [preset, setPreset] = useState<typeof presets[number]>("12m");
  const period = useMemo(() => ({ ytd: ytdPeriod, "12m": defaultPeriod, all: allTimePeriod })[preset](today), [preset, today]);
  return { period, preset, setPreset };
}

export { formatPercent as percent } from "@/lib/formatters";
