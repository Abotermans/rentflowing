import type { Loan, Due } from "./ledger";
import type { Share } from "./allocation";
import { buildSchedule, cycleDay, paymentDate, periodInterest, assertCents, validDay } from "./schedule";

export type ChangeKind =
  | "rate"
  | "extension"
  | "prepayment"
  | "holiday"
  | "fees"
  | "payoff"
  | "refinance"
  | "drawdown"
  | "manual";
export interface Revision {
  kind: ChangeKind;
  date: string;
  amount?: number;
  rate?: number;
  insurance?: number;
  fees?: number;
  periods?: number;
  manual?: Due[];
}
export type LoanChange =
  | (Revision & { schedule: Due[] })
  | { kind: "allocation"; date: string; shares: Share[] };

export function openingAt(loan: Loan, date: string) {
  return (
    loan.terms.opening +
    loan.history.reduce((sum, e) => sum + (e.kind === "drawdown" && e.date <= date ? (e.amount ?? 0) : 0), 0)
  );
}

export function latestAllocation(loan: Loan) {
  return loan.shares.reduce((last, s) => s.effectiveDate > last ? s.effectiveDate : last, "");
}

// A change starts at an existing due date. Never shift later due dates when that date is in February.
export function revise(loan: Loan, input: Revision): LoanChange {
  const { kind, date, amount = 0, periods = 0 } = input;
  const terms = loan.terms;
  if (loan.revisionBlocked) throw Error("revisionBlocked");
  const index = loan.schedule.findIndex((d) => d.dueDate === date);
  if (
    index < 0 ||
    loan.status !== "active" ||
    loan.payments.some((p) => p.due_date >= date) ||
    loan.history.some(
      (h) => h.date > date && !["payment", "reversal", "allocation", "draft"].includes(h.kind),
    )
  )
    throw Error("locked");
  const balance =
    openingAt(loan, date) - loan.schedule.slice(0, index).reduce((sum, r) => sum + r.principal, 0);
  const old = loan.schedule.slice(index);
  const first = old[0];
  const rows: Due[] = [];
  if (kind === "payoff" || kind === "refinance") {
    if (date < latestAllocation(loan)) throw Error("futureAllocation");
    return { ...input, schedule: [{ ...first, principal: balance }] };
  }
  if (kind === "manual") {
    const manual = input.manual ?? [];
    const maturity = manual.at(-1)?.dueDate ?? "";
    if (maturity && maturity < latestAllocation(loan)) throw Error("futureAllocation");
    return {
      ...input,
      schedule: buildSchedule({
        ...terms,
        opening: balance,
        method: "manual",
        firstDue: date,
        maturity,
        manual,
        paymentOverride: undefined,
      }),
    };
  }
  if (kind === "fees") {
    if (input.insurance == null || input.fees == null) throw Error("invalidAmount");
    assertCents(input.insurance);
    assertCents(input.fees);
    return { ...input, schedule: old.map((d) => ({ ...d, insurance: input.insurance!, fees: input.fees! })) };
  }
  if (terms.method === "manual") throw Error("manual");
  // Older fee-only revisions removed the override field, not the agreed payments.
  const fixedAmount = terms.paymentOverride ?? loan.history.find((e) => e.kind === "active")?.paymentOverride;
  if (fixedAmount && kind !== "holiday") throw Error("fixedInstalment");
  if (kind === "rate" && (!Number.isFinite(input.rate) || input.rate! < 0 || input.rate! > 100))
    throw Error("rate");
  if (kind === "extension" || kind === "holiday") {
    if (!Number.isInteger(periods) || periods < 1 || periods > 600 || periods + loan.schedule.length > 1200)
      throw Error("duration");
  }
  if (kind === "prepayment" || kind === "drawdown") {
    assertCents(amount);
    if (!amount || old.length < 2) throw Error("amount");
    if (kind === "prepayment" && amount + first.principal >= balance) throw Error("payoff");
  }
  const day = (offset: number) => cycleDay(terms, index + offset);
  if (old.some((d, i) => d.dueDate !== day(i))) throw Error("manual");
  const events = loan.history.filter((event) => event.date === date);
  const prepaid = events.some((e) => e.kind === "prepayment");
  const drawn = events.reduce((n, e) => n + (e.kind === "drawdown" ? e.amount ?? 0 : 0), 0);
  const annualRate = kind === "rate" ? input.rate! : terms.annualRate;
  let rest = balance + (kind === "drawdown" ? amount : 0);
  assertCents(rest);

  // Same-day draws fund principal immediately but earn interest only next cycle.
  function keep(principal: number) {
    const opening = rows.length ? rest : balance - drawn;
    const interest = periodInterest(opening, annualRate, terms.frequency);
    rows.push({ dueDate: day(rows.length), principal, interest, insurance: first.insurance, fees: first.fees });
    rest -= principal;
  }
  if (kind === "holiday") {
    if (prepaid) throw Error("principalCommitment");
    for (let i = 0; i < periods; i++) keep(0);
    // Without new funds, a holiday shifts the agreed repayments, including
    // any final balloon. Re-amortizing would silently replace a bank amount.
    if (!drawn) {
      for (const row of old) keep(row.principal);
      if (!validDay(rows.at(-1)!.dueDate)) throw Error("invalidDates");
      return { ...input, schedule: rows };
    }
  }

  // Chronological revisions leave only a committed first payment and/or
  // consecutive principal-free rows before the re-amortizable tail.
  const fixedFirst = kind === "prepayment" || kind === "drawdown" ||
    (kind !== "holiday" && (prepaid || drawn > 0));
  for (const row of old) {
    if (row === first && fixedFirst) keep(row.principal + (kind === "prepayment" ? amount : 0));
    else if (!row.principal || (kind === "rate" && terms.method !== "annuity")) keep(row.principal);
    else break;
  }
  const count = old.length + (kind === "extension" || kind === "holiday" ? periods : 0) - rows.length;
  if (!count) return { ...input, schedule: rows };
  if (!rest) throw Error("principalCommitment");
  // Calculate the instalments on an untruncated anchor, then restore contractual dates.
  const anchor = "2000-01-01";
  const generated = buildSchedule({
    ...terms,
    opening: rest,
    balanceDate: "1999-12-01",
    firstDue: anchor,
    anchorAtOpening: false,
    maturity: paymentDate(anchor, (count - 1) * terms.frequency),
    annualRate,
    insurance: first.insurance,
    fees: first.fees,
    paymentOverride: undefined,
  });
  const offset = rows.length;
  generated.forEach((d, i) => rows.push({ ...d, dueDate: day(offset + i) }));
  if (!validDay(rows.at(-1)!.dueDate)) throw Error("invalidDates");
  return { ...input, schedule: rows };
}
