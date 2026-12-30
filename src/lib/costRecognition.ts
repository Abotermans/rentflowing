import type { CostEntry } from "@/types/costs";
import type { Period } from "@/lib/profitability";
import { prorateMoney, roundMoney } from "@/lib/money";
import { paymentDate, validDay } from "@/lib/loans/schedule";

const DAY = 86400000;

function parseISO(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

function diffDays(a: string, b: string): number {
  return Math.max(0, Math.round((parseISO(b) - parseISO(a)) / DAY) + 1);
}

function maxISO(a: string, b: string) { return a > b ? a : b; }
function minISO(a: string, b: string) { return a < b ? a : b; }

export function isAmortizedCost(entry: Pick<CostEntry, "recognitionMode">): boolean {
  return entry.recognitionMode === "amortized";
}

export function getCostRecognitionStart(entry: Pick<CostEntry, "recognitionMode" | "startDate" | "amortizationStartDate">): string {
  return isAmortizedCost(entry) && entry.amortizationStartDate ? entry.amortizationStartDate : entry.startDate;
}

export function getCostRecognitionEnd(entry: Pick<CostEntry, "recognitionMode" | "startDate" | "endDate" | "amortizationStartDate" | "amortizationEndDate">): string | null {
  if (isAmortizedCost(entry)) return entry.amortizationEndDate ?? entry.amortizationStartDate ?? entry.startDate;
  return entry.endDate;
}

export function getCostRecognitionWindow(entry: Pick<CostEntry, "recognitionMode" | "startDate" | "endDate" | "amortizationStartDate" | "amortizationEndDate">): { start: string; end: string | null } {
  return { start: getCostRecognitionStart(entry), end: getCostRecognitionEnd(entry) };
}

type CostSchedule = Pick<CostEntry, "startDate" | "endDate" | "recognitionMode" | "amortizationStartDate" | "amortizationEndDate">
  & Partial<Pick<CostEntry, "frequency">>;

export function recurringMonths(entry: Partial<Pick<CostEntry, "frequency">>): number {
  return entry.frequency === "monthly" ? 1 : entry.frequency === "quarterly" ? 3 : entry.frequency === "yearly" ? 12 : 0;
}

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
}

// Bounds apply to the due date, not the amortization tail. Always advance
// from the original anchor (Jan 31 -> Feb 28 -> Mar 31).
export function costOccurrenceOffsets(entry: CostSchedule, period: Period, start = entry.startDate, end = start): number[] {
  if (!validDay(entry.startDate) || !validDay(period.start) || !validDay(period.end)
    || period.start > period.end || !validDay(start) || !validDay(end) || end < start) return [];
  const step = recurringMonths(entry);
  const first = step ? Math.max(0, Math.ceil((monthIndex(period.start) - monthIndex(end)) / step) * step) : 0;
  const last = step ? monthIndex(period.end) - monthIndex(start) : 0;
  const offsets: number[] = [];
  for (let offset = first; offset <= last; offset += step || 1) {
    const due = paymentDate(entry.startDate, offset);
    if (!validDay(due) || (entry.endDate && due > entry.endDate)) break;
    if (paymentDate(start, offset) <= period.end && paymentDate(end, offset) >= period.start) offsets.push(offset);
  }
  return offsets;
}

/** A nonrecurring invoice may have a separate service period for settlement.
 * For a recurring invoice endDate is only the inclusive last due date. */
export function costPeriods(entry: CostSchedule, period: Period, settlement = false): Period[] {
  const start = getCostRecognitionStart(entry);
  const end = isAmortizedCost(entry) || (settlement && !recurringMonths(entry))
    ? getCostRecognitionEnd(entry) ?? start : start;
  return costOccurrenceOffsets(entry, period, start, end).map(offset => ({
    start: paymentDate(start, offset), end: paymentDate(end, offset),
  }));
}

export function recognizeAmountForPeriod(amount: number, start: string, end: string | null, period: Period): number {
  const recognitionEnd = end ?? start;
  if (!start || !recognitionEnd) return 0;
  const totalDays = diffDays(start, recognitionEnd);
  if (totalDays <= 0) return 0;
  const overlapStart = maxISO(start, period.start);
  const overlapEnd = minISO(recognitionEnd, period.end);
  if (overlapStart > overlapEnd) return 0;
  const daysBefore = Math.round((parseISO(overlapStart) - parseISO(start)) / DAY);
  const daysThrough = daysBefore + diffDays(overlapStart, overlapEnd);
  return roundMoney(prorateMoney(amount, daysThrough, totalDays) -
    prorateMoney(amount, daysBefore, totalDays));
}

export function recognizeCostAmountForPeriod(
  entry: CostSchedule,
  amount: number,
  period: Period,
): number {
  return roundMoney(costPeriods(entry, period).reduce((sum, window) =>
    sum + recognizeAmountForPeriod(amount, window.start, window.end, period), 0));
}
