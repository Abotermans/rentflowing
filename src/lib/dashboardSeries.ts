import type { CashReceipt, ReceivableItem } from "@/types/receivables";
import { normalizeCurrencyCode } from "@/lib/formatters";
import { sumMoneyByCurrency } from "@/lib/money";

export function shiftDashboardMonth(month: string, offset: number): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isInteger(offset)) {
    throw new Error("A valid reporting month and integer offset are required.");
  }
  const [year, value] = month.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, value - 1 + offset, 1);
  return date.toISOString().slice(0, 7);
}

/** Due-date cash view, not accrual revenue; never combine currencies in a chart. */
export function buildDashboardSeries(
  receivables: readonly ReceivableItem[],
  receipts: readonly CashReceipt[],
  endingMonth: string,
  currency: string,
) {
  const code = normalizeCurrencyCode(currency);
  return Array.from({ length: 7 }, (_, index) => {
    const month = shiftDashboardMonth(endingMonth, index - 6);
    const due = receivables.filter(item => item.dueDate.startsWith(`${month}-`)
      && item.status !== "cancelled" && item.itemType !== "deposit" && item.itemType !== "guarantee"
      && normalizeCurrencyCode(item.currencyCode) === code);
    const received = receipts.filter(item => item.paymentDate.startsWith(`${month}-`)
      && !["reversed", "refunded", "exception"].includes(item.status)
      && item.amountReceived > 0 && normalizeCurrencyCode(item.currencyCode) === code);
    return {
      month,
      due: sumMoneyByCurrency(due.map(item => ({ amount: item.expectedAmount, currencyCode: code })))[0]?.amount ?? 0,
      received: sumMoneyByCurrency(received.map(item => ({ amount: item.amountReceived, currencyCode: code })))[0]?.amount ?? 0,
    };
  });
}
