import { Decimal } from "../decimal";

export type LoanMethod = "annuity" | "linear" | "bullet" | "manual";
export type LoanFrequency = 1 | 3 | 12; // months between payments
export interface Components {
  principal: number;
  interest: number;
  insurance: number;
  fees: number;
}
export interface Installment extends Components {
  dueDate: string;
  opening: number;
  closing: number;
  total: number;
}
export interface LoanTerms {
  // All monetary fields are integer cents. Imported loans start at the verified balance.
  opening: number;
  balanceDate: string;
  firstDue: string;
  anchorAtOpening?: boolean;
  maturity: string;
  annualRate: number; // nominal annual percentage
  frequency: LoanFrequency;
  method: LoanMethod;
  insurance: number;
  fees: number;
  paymentOverride?: number; // principal and interest only
  manual?: (Components & { dueDate: string })[];
}

export function assertCents(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("invalidAmount");
}

export function totalPayment(parts: Components) {
  const values = [parts.principal, parts.interest, parts.insurance, parts.fees];
  values.forEach(assertCents);
  const sum = values.reduce((a, b) => a + b, 0);
  assertCents(sum);
  return sum;
}

export function validDay(day: string) {
  return (
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  );
}

// Always advance from the original day, so a short February never shifts March.
export function paymentDate(first: string, months: number) {
  if (!validDay(first) || !Number.isInteger(months) || months < 0) throw new Error("invalidDates");
  const [year, month, day] = first.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
}

const round = (value: Decimal) => value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

// Keep the full product of a safe-integer balance and the nominal percentage.
// Dividing the rate first can truncate a repeating decimal just below a half cent.
const Interest = Decimal.clone({ precision: 40 });
export function periodInterest(balance: number, annualRate: number, frequency: LoanFrequency) {
  return round(new Interest(balance).times(annualRate).times(frequency).div(1200));
}

export function cycleDay(terms: LoanTerms, index: number) {
  return terms.anchorAtOpening
    ? paymentDate(terms.balanceDate, (index + 1) * terms.frequency)
    : paymentDate(terms.firstDue, index * terms.frequency);
}

export function buildSchedule(terms: LoanTerms): Installment[] {
  const { opening, firstDue, maturity, balanceDate, frequency, method, annualRate, paymentOverride } = terms;
  [opening, terms.insurance, terms.fees].forEach(assertCents);
  if (!opening) throw new Error("invalidAmount");
  if (![balanceDate, firstDue, maturity].every(validDay) || balanceDate >= firstDue || maturity < firstDue)
    throw new Error("invalidDates");
  if (![1, 3, 12].includes(frequency) || !["annuity", "linear", "bullet", "manual"].includes(method))
    throw new Error("invalidMethod");
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) throw new Error("invalidRate");
  if (paymentOverride != null) {
    assertCents(paymentOverride);
    if (!paymentOverride || method !== "annuity") throw new Error("invalidOverride");
  }

  let balance = opening;
  const rows: Installment[] = [];
  function append(dueDate: string, parts: Components) {
    const total = totalPayment(parts);
    if (!validDay(dueDate) || dueDate <= (rows.at(-1)?.dueDate ?? balanceDate) || dueDate > maturity)
      throw new Error("invalidDates");
    if (parts.principal > balance || (parts.principal === balance && dueDate !== maturity))
      throw new Error("earlyPayoff");
    rows.push({
      dueDate,
      opening: balance,
      closing: balance - parts.principal,
      principal: parts.principal,
      interest: parts.interest,
      insurance: parts.insurance,
      fees: parts.fees,
      total,
    });
    balance -= parts.principal;
  }
  if (method === "manual") {
    if ((terms.manual?.length ?? 0) > 1200) throw new Error("manualMismatch");
    for (const row of terms.manual ?? []) append(row.dueDate, row);
    if (balance || rows[0]?.dueDate !== firstDue || rows.at(-1)?.dueDate !== maturity)
      throw new Error("manualMismatch");
    return rows;
  }

  const first = new Date(firstDue);
  const end = new Date(maturity);
  const months =
    (end.getUTCFullYear() - first.getUTCFullYear()) * 12 + end.getUTCMonth() - first.getUTCMonth();
  if (
    months % frequency ||
    cycleDay(terms, 0) !== firstDue ||
    cycleDay(terms, months / frequency) !== maturity ||
    months / frequency >= 1200
  )
    throw new Error("offCycleMaturity");
  const count = months / frequency + 1;
  const rate = new Decimal(annualRate).times(frequency).div(1200);
  const amount = new Decimal(opening);
  const annuity =
    paymentOverride ??
    round(
      rate.isZero()
        ? amount.div(count)
        : amount.times(rate).div(new Decimal(1).minus(rate.plus(1).pow(-count))),
    );
  for (let i = 0; i < count; i++) {
    const interest = periodInterest(balance, annualRate, frequency);
    let principal = 0;
    if (i === count - 1) principal = balance;
    else if (
      !paymentOverride &&
      (method === "linear" ||
        (method === "annuity" && rate.isZero() && (annuity === 0 || annuity * (count - 1) >= opening)))
    ) {
      principal =
        Number((BigInt(opening) * BigInt(i + 1) + BigInt(Math.floor(count / 2))) / BigInt(count)) -
        (opening - balance);
      principal = Math.min(balance - 1, principal);
    } else if (method === "annuity") {
      principal = annuity - interest;
      if (principal <= 0) throw new Error("paymentTooLow");
    }
    append(cycleDay(terms, i), {
      principal,
      interest,
      insurance: terms.insurance,
      fees: terms.fees,
    });
  }
  return rows;
}
