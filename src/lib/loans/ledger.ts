import { type Components, type LoanTerms, totalPayment } from "./schedule";
import type { Share } from "./allocation";
import { Decimal } from "../decimal";
import { formatCurrency } from "../formatters";
import { openingAt } from "./changes";

export type Due = Components & { dueDate: string };
export type Payment = Components & {
  id: string;
  due_date: string;
  paid_on: string;
  reversed_on: string | null;
};
export type Agreement = LoanTerms & {
  imported: boolean;
  variable: boolean;
  notes: string;
  trackingStart?: string;
  original?: number;
  startDate?: string;
};
export interface Loan {
  id: string;
  portfolio_id: string;
  revision: number;
  revisionBlocked?: boolean;
  reference: string;
  label: string;
  lender: string;
  currency: string;
  tracking: "scheduled" | "actual";
  status: "draft" | "active" | "repaid" | "cancelled";
  terms: Agreement;
  shares: (Share & { effectiveDate: string })[];
  schedule: Due[];
  payments: Payment[];
  history: {
    kind: string;
    date: string;
    created: string;
    amount?: number;
    rate?: number | null;
    paymentOverride?: number;
  }[];
}
export type LoanInput = Pick<Loan, "label" | "reference" | "lender" | "currency" | "tracking" | "terms"> & {
  status: "draft" | "active";
  shares: Share[];
  schedule: Due[];
};

export const money = (cents: number, currency: string) => formatCurrency(cents / 100, currency);
export function cents(value: string) {
  const clean = value.trim().replace(",", ".");
  if (!/^\d+([.]\d{1,2})?$/.test(clean)) return NaN;
  const amount = new Decimal(clean).times(100).toNumber();
  return Number.isSafeInteger(amount) ? amount : NaN;
}

export function remainingPayments(loan: Loan, date: string) {
  const remaining = new Map(loan.schedule.map((row) => [row.dueDate, { ...row }]));
  for (const payment of loan.payments) {
    if (payment.paid_on > date || (payment.reversed_on && payment.reversed_on <= date)) continue;
    const due = remaining.get(payment.due_date);
    if (!due) throw new Error("unmatchedPayment");
    for (const key of ["principal", "interest", "insurance", "fees"] as const) due[key] -= payment[key];
    totalPayment(due);
  }
  return remaining;
}

// A backdated payment also consumes headroom on every subsequent day. Apply
// same-day reversals before additions so replacements never overlap.
export function repaymentLimits(loan: Loan, date: string) {
  const remaining = remainingPayments(loan, date);
  const limits = new Map([...remaining].map(([key, row]) => [key, { ...row }]));
  const events = loan.payments.flatMap((payment) => [
    { date: payment.paid_on, sign: -1, payment },
    ...(payment.reversed_on ? [{ date: payment.reversed_on, sign: 1, payment }] : []),
  ]);
  events.sort((a, b) => a.date.localeCompare(b.date) || b.sign - a.sign);
  for (const event of events) {
    if (event.date <= date) continue;
    const { payment, sign } = event;
    const due = remaining.get(payment.due_date)!;
    const limit = limits.get(payment.due_date)!;
    for (const key of ["principal", "interest", "insurance", "fees"] as const) {
      due[key] += sign * payment[key];
      limit[key] = Math.min(limit[key], due[key]);
    }
  }
  return limits;
}

export function scheduledThrough(loan: Loan, date: string) {
  return loan.tracking === "scheduled" || (!!loan.terms.trackingStart && date < loan.terms.trackingStart);
}

export function principalPaid(loan: Loan, date: string, projectFrom?: string) {
  const paid = new Map<string, number>();
  for (const p of loan.payments) {
    if (p.paid_on > date || (p.reversed_on && p.reversed_on <= date)) continue;
    paid.set(p.due_date, (paid.get(p.due_date) ?? 0) + p.principal);
  }
  // Scheduled and projected instalments replace, never add to, early payments.
  for (const row of loan.schedule) {
    if (row.dueDate > date) break;
    if (scheduledThrough(loan, row.dueDate) || (projectFrom && row.dueDate >= projectFrom))
      paid.set(row.dueDate, row.principal);
  }
  return paid;
}

export function balanceOn(loan: Loan, date: string, projectFrom?: string) {
  if (date < loan.terms.balanceDate || loan.status === "cancelled" || loan.status === "draft") return null;
  let balance = openingAt(loan, date);
  for (const amount of principalPaid(loan, date, projectFrom).values()) balance -= amount;
  return balance;
}

export function currentRate(loan: Loan, date: string) {
  // History is newest revision first; same-day corrections supersede earlier entries.
  return (
    loan.history.find((e) => e.rate != null && (e.kind === "active" || (e.kind === "rate" && e.date <= date)))
      ?.rate ?? loan.terms.annualRate
  );
}

export function awaitsPayoffConfirmation(loan: Loan, date: string) {
  return loan.status === "active" && loan.tracking === "scheduled" && date >= loan.terms.maturity;
}

export function* unpaidDues(loan: Loan, date: string): Generator<{ scheduled: Due; remaining: Due }, undefined> {
  if (loan.status !== "active") return;
  const unpaid = loan.tracking === "actual" ? remainingPayments(loan, date) : undefined;
  for (const scheduled of loan.schedule) {
    if (unpaid ? scheduledThrough(loan, scheduled.dueDate) : scheduled.dueDate <= date) continue;
    const remaining = unpaid?.get(scheduled.dueDate) ?? scheduled;
    if (totalPayment(remaining) > 0) yield { scheduled, remaining };
  }
}

export function nextDue(loan: Loan, date: string) {
  return unpaidDues(loan, date).next().value?.remaining;
}
