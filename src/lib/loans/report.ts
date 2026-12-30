import { splitPaidCents } from "../money";
import { assetKey, distribute, type Asset, type Share } from "./allocation";
import {
  awaitsPayoffConfirmation, balanceOn, principalPaid, scheduledThrough, unpaidDues, type Due, type Loan,
} from "./ledger";
import type { Components } from "./schedule";

export const parts = ["principal", "interest", "insurance", "fees"] as const;
export type Scope = { propertyId: string; unitId?: string };

export function sharesAt(loan: Loan, date: string) {
  const effective = loan.shares.reduce(
    (last, s) => (s.effectiveDate <= date && s.effectiveDate > last ? s.effectiveDate : last),
    "",
  );
  return loan.shares.filter((s) => s.effectiveDate === effective);
}
export function matches(a: Asset, scope?: Scope) {
  return !scope || (scope.propertyId === a.propertyId && (!scope.unitId || a.unitId === scope.unitId));
}

export function assignedDuring(loan: Loan, from: string, to: string, scope: Scope) {
  return sharesAt(loan, from).some((s) => matches(s, scope)) ||
    loan.shares.some((s) => s.effectiveDate > from && s.effectiveDate <= to && matches(s, scope));
}

type Split = Map<string, number>;
type Bills = Map<string, Split>;

function subtotal(shares: Share[], split: Split, scope: Scope) {
  return shares.reduce((n, s) => n + (matches(s, scope) ? split.get(assetKey(s))! : 0), 0);
}

// One standalone movement, not a closing balance.
export function portion(loan: Loan, date: string, value: number, scope?: Scope) {
  if (!scope || !value) return value;
  const shares = sharesAt(loan, date);
  return Math.sign(value) * subtotal(shares, distribute(Math.abs(value), shares), scope);
}

function addSplit(target: Split, split: Split, sign = 1) {
  for (const [key, cents] of split) target.set(key, (target.get(key) ?? 0) + sign * cents);
}

// Freeze the principal billed to each asset in due-date order. Keep ordinary
// largest-remainder splits until one would overdraw an asset. At payoff each
// asset owes exactly its own remaining cents, including any earlier rounding.
function principalBills(loan: Loan, through: string, freezeAt = through): Bills {
  const bills: Bills = new Map();
  const draws = new Map<string, number[]>();
  for (const event of loan.history) {
    if (event.kind !== "drawdown" || !event.amount) continue;
    const amounts = draws.get(event.date) ?? [];
    amounts.push(event.amount);
    draws.set(event.date, amounts);
  }
  let remaining = loan.terms.opening;
  let available: Split = new Map();
  let effective = "";
  for (const row of loan.schedule) {
    if (row.dueDate > through) break;
    const shares = sharesAt(loan, row.dueDate > freezeAt ? freezeAt : row.dueDate);
    if (shares[0].effectiveDate !== effective) {
      effective = shares[0].effectiveDate;
      available = distribute(remaining, shares);
    }
    for (const amount of draws.get(row.dueDate) ?? []) {
      addSplit(available, distribute(amount, shares));
      remaining += amount;
    }
    let split = distribute(row.principal, shares);
    if (row.principal === remaining) split = new Map(available);
    else if (shares.some((s) => split.get(assetKey(s))! > available.get(assetKey(s))!)) {
      const funded = shares.map((s) => ({ ...s, weight: available.get(assetKey(s))! })).filter((s) => s.weight);
      const capped = distribute(row.principal, funded);
      for (const key of split.keys()) split.set(key, capped.get(key) ?? 0);
    }
    bills.set(row.dueDate, split);
    addSplit(available, split, -1);
    remaining -= row.principal;
  }
  return bills;
}

function paidPortion(loan: Loan, due: Due, key: keyof Components, amount: number, scope?: Scope, bills?: Bills) {
  if (!scope || !amount) return amount;
  const principal = key === "principal" ? bills?.get(due.dueDate) : undefined;
  if (!principal && amount === due[key]) return portion(loan, due.dueDate, amount, scope);
  const shares = sharesAt(loan, due.dueDate);
  const bill = principal ?? distribute(due[key], shares);
  return subtotal(shares, splitPaidCents(bill, due[key], amount), scope);
}

// Round the entire bill and the cumulative paid amount, not the remainder.
export function duePortion(loan: Loan, scheduled: Due, remaining: Due, scope?: Scope, plan?: Bills) {
  const bills = plan ?? (scope && loan.shares.length > 1 ? principalBills(loan, scheduled.dueDate) : undefined);
  return parts.reduce(
    (sum, key) =>
      sum +
      paidPortion(loan, scheduled, key, scheduled[key], scope, bills) -
      paidPortion(loan, scheduled, key, scheduled[key] - remaining[key], scope, bills),
    0,
  );
}

export function nextDueInScope(loan: Loan, date: string, scope?: Scope) {
  if (scope && !loan.shares.some((s) => matches(s, scope))) return;
  let plan: Bills | undefined;
  for (const { scheduled, remaining } of unpaidDues(loan, date)) {
    const { dueDate } = scheduled;
    if (scope && !sharesAt(loan, dueDate).some((s) => matches(s, scope))) continue;
    const amount = duePortion(loan, scheduled, remaining, scope, plan);
    if (amount > 0) return { dueDate, amount };
    // Only scan the full plan if a share rounded to zero or was paid off
    // before the rest of the bill. Reuse it for all subsequent candidates.
    plan ??= principalBills(loan, loan.terms.maturity);
  }
}

function lastBill(loan: Loan, date: string) {
  return loan.payments.reduce((last, p) => p.paid_on <= date && p.due_date > last ? p.due_date : last, date);
}

// At reassignment, transfer the contractual opening and outstanding arrears
// to the new split. Cash remains attributed to the original bill's assets.
export function allocatedBalances(loan: Loan, date: string, projectFrom?: string, bills?: Bills) {
  const shares = sharesAt(loan, date);
  const start = shares[0].effectiveDate;
  const through = lastBill(loan, date);
  // An early payment may be for a bill whose future assets differ from today's.
  const plan = !bills || (through > date && sharesAt(loan, through)[0].effectiveDate !== start)
    ? principalBills(loan, through, date)
    : bills;
  const paid = principalPaid(loan, date, projectFrom);
  let opening = loan.terms.opening;
  const changes: Split = new Map();
  for (const e of loan.history) {
    if (e.kind !== "drawdown" || !e.amount || e.date > date) continue;
    if (e.date < start) opening += e.amount;
    else addSplit(changes, distribute(e.amount, shares));
  }
  for (const row of loan.schedule) {
    if (row.dueDate > through) break;
    const amount = paid.get(row.dueDate) ?? 0;
    if (row.dueDate < start) {
      opening -= row.principal;
      if (amount === row.principal) continue;
      const arrears = distribute(row.principal, shares);
      addSplit(changes, arrears);
      addSplit(changes, splitPaidCents(arrears, row.principal, amount), -1);
    } else if (amount) {
      addSplit(changes, splitPaidCents(plan.get(row.dueDate)!, row.principal, amount), -1);
    }
  }
  const balances = distribute(opening, shares);
  addSplit(balances, changes);
  return balances;
}

export function financeReport(loans: Loan[], from: string, to: string, scope?: Scope, projectFrom?: string) {
  const scheduled: Components = { principal: 0, interest: 0, fees: 0, insurance: 0 };
  const actual = { ...scheduled };
  let knownBalance = 0, estimated = false, incomplete = false;
  let known = false, unknown = false, notStarted = false;
  const currencies = new Set<string>();
  for (const loan of loans) {
    if (loan.status === "draft" || loan.status === "cancelled" || !loan.shares.some((s) => matches(s, scope)))
      continue;
    const { balanceDate, imported, startDate } = loan.terms;
    const missing = imported && from < balanceDate && (!startDate || (startDate < balanceDate && startDate <= to)) &&
      sharesAt(loan, balanceDate).some((s) => matches(s, scope));
    incomplete ||= missing;
    const outstanding = balanceOn(loan, to, projectFrom);
    if (outstanding === null && !missing) {
      notStarted = true;
      continue;
    }
    currencies.add(loan.currency);
    if (currencies.size > 1) throw new Error("currencyMismatch");
    if (outstanding === null) {
      unknown = true;
      continue;
    }
    const current = sharesAt(loan, to);
    const included = current.some((s) => matches(s, scope));
    known ||= !scope || assignedDuring(loan, from, to, scope);
    const principal = scope && loan.shares.length > 1 ? principalBills(loan, lastBill(loan, to)) : undefined;
    if (included) {
      knownBalance += scope && principal
        ? subtotal(current, allocatedBalances(loan, to, projectFrom, principal), scope)
        : outstanding;
    }
    // A scheduled zero is still projected, even when the whole window follows maturity.
    estimated ||= included && (
      (scheduledThrough(loan, to) && outstanding > 0) || awaitsPayoffConfirmation(loan, to)
    );
    for (const row of loan.schedule) {
      if (row.dueDate < from || row.dueDate > to) continue;
      estimated ||=
        scheduledThrough(loan, row.dueDate) && sharesAt(loan, row.dueDate).some((s) => matches(s, scope));
      for (const key of parts) scheduled[key] += paidPortion(loan, row, key, row[key], scope, principal);
    }
    // Split cumulative paid amounts at each boundary, not each bank transaction.
    // This also unwinds reversals that fall in a later reporting period.
    if (!loan.payments.length) continue;
    const bills = new Map(loan.schedule.map((row) => [row.dueDate, row]));
    for (const boundary of ["before", "end"] as const) {
      const included = (day: string) => (boundary === "before" ? day < from : day <= to);
      const paid = new Map<string, Components>();
      for (const payment of loan.payments) {
        if (!included(payment.paid_on) || (payment.reversed_on && included(payment.reversed_on))) continue;
        const sum = paid.get(payment.due_date) ?? { principal: 0, interest: 0, fees: 0, insurance: 0 };
        for (const key of parts) sum[key] += payment[key];
        paid.set(payment.due_date, sum);
      }
      for (const [date, sum] of paid) {
        for (const key of parts)
          actual[key] +=
            (boundary === "before" ? -1 : 1) * paidPortion(loan, bills.get(date)!, key, sum[key], scope, principal);
      }
    }
  }
  const expense = scheduled.interest + scheduled.insurance + scheduled.fees;
  const service = scheduled.principal + scheduled.interest;
  known ||= parts.some((key) => actual[key] !== 0);
  const coverage = unknown ? (known ? "partial" : "unknown") : (!known && notStarted ? "notStarted" : "complete");
  return {
    balance: unknown ? null : knownBalance, knownBalance, coverage, incomplete,
    estimated, scheduled, actual, expense, service, total: expense + scheduled.principal,
  };
}
