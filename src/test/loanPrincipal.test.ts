import { expect, it } from "vitest";
import { assetKey, distribute } from "@/lib/loans/allocation";
import { allocatedBalances, duePortion, financeReport } from "@/lib/loans/report";
import { balanceOn, type Loan } from "@/lib/loans/ledger";
import { paymentDate } from "@/lib/loans/schedule";

const start = "2025-12-31";
const first = "2026-01-31";
const shares = [5, 3, 1].map((weight, i) => ({
  propertyId: "p", unitId: String(i), weight, effectiveDate: start,
}));
function loanFor(principals: number[], tracking: Loan["tracking"] = "scheduled", drawdown = 0): Loan {
  const schedule = principals.map((principal, i) => ({
    dueDate: paymentDate(first, i), principal, interest: 0, insurance: 0, fees: 0,
  }));
  return {
    id: "loan", label: "Mortgage", lender: "Bank", reference: "L", currency: "EUR", revision: 1,
    status: "active", portfolio_id: "demo", tracking, shares, payments: [], schedule,
    history: drawdown ? [{ kind: "drawdown", date: schedule[1].dueDate, created: start, amount: drawdown }] : [],
    terms: {
      opening: principals.reduce((sum, n) => sum + n, 0) - drawdown,
      annualRate: 0, balanceDate: start, firstDue: first, maturity: schedule.at(-1)!.dueDate,
      insurance: 0, fees: 0, method: "manual", frequency: 1, imported: false, variable: false, notes: "",
    },
  };
}

it("subtracts the billed 111.11 from 10,000.00 and reconciles each unit through drawdown and payoff", () => {
  const drawdown = 100_003;
  const loan = loanFor([100_000, 1, 1, 9_000_006], "scheduled", drawdown);
  expect(loan.terms.opening).toBe(9_000_005);
  expect(financeReport([loan], start, first, shares[2])).toMatchObject({
    scheduled: { principal: 11_111 }, balance: 988_889,
  });
  for (const [i, row] of loan.schedule.entries()) {
    const previous = i ? loan.schedule[i - 1].dueDate : start;
    const draws = distribute(i === 1 ? drawdown : 0, shares);
    let closing = 0;
    for (const scope of shares) {
      const opening = financeReport([loan], start, previous, scope).balance!;
      const report = financeReport([loan], row.dueDate, row.dueDate, scope);
      expect(report.balance).toBe(opening + draws.get(assetKey(scope))! - report.scheduled.principal);
      expect(report.balance).toBeGreaterThanOrEqual(0);
      expect(report.balance).toBe(allocatedBalances(loan, row.dueDate).get(assetKey(scope)));
      expect(duePortion(loan, row, row, scope)).toBe(report.scheduled.principal);
      closing += report.balance!;
    }
    expect(closing).toBe(balanceOn(loan, row.dueDate));
  }
});

it("never increases a balance or overdraws an asset on a one-cent repayment", () => {
  for (const amount of [5, 14, 23]) {
    const loan = loanFor(Array(amount).fill(1));
    for (const scope of shares) {
      let balance = distribute(amount, shares).get(assetKey(scope))!;
      for (const { dueDate } of loan.schedule) {
        const report = financeReport([loan], dueDate, dueDate, scope);
        expect(report.balance).toBe(balance - report.scheduled.principal);
        expect(report.balance).toBeGreaterThanOrEqual(0);
        expect(report.balance).toBeLessThanOrEqual(balance);
        balance = report.balance!;
      }
      expect(balance).toBe(0);
    }
  }
});

it("reconciles early partial payments, reversals, projections and final payoff against the same bills", () => {
  const loan = loanFor([100_000, 1, 8_900_004], "actual");
  const [a, b, c] = loan.schedule;
  const pay = (row: typeof a, principal: number, day: string, reversed_on: string | null = null) => ({
    ...row, id: day, paid_on: day, due_date: row.dueDate, principal, reversed_on,
  });
  loan.payments = [
    pay(a, 60_000, "2026-01-05", "2026-02-01"),
    pay(b, 1, "2026-01-10"),
    pay(a, 40_000, first),
    pay(a, 60_000, "2026-02-03"),
    pay(c, c.principal, c.dueDate),
  ];
  const steps = ["2026-01-05", "2026-01-10", first, "2026-02-01", "2026-02-03", c.dueDate];
  for (const scope of shares) {
    let balance = financeReport([loan], start, start, scope).balance!;
    for (const day of steps) {
      const r = financeReport([loan], day, day, scope);
      expect(r.balance).toBe(balance - r.actual.principal);
      expect(r.balance).toBeGreaterThanOrEqual(0);
      balance = r.balance!;
    }
    expect(balance).toBe(0);
    const snapshot = { ...loan, payments: loan.payments.slice(0, 2).map((p) => ({ ...p, reversed_on: null })) };
    const projected = financeReport([snapshot], first, b.dueDate, scope, first);
    const unpaid = duePortion(snapshot, a, { ...a, principal: 40_000 }, scope);
    expect(projected.balance).toBe(financeReport([snapshot], start, "2026-01-10", scope).balance! - unpaid);
    expect(financeReport([snapshot], first, c.dueDate, scope, first).balance).toBe(0);
    expect(financeReport([snapshot], first, b.dueDate, undefined, first).balance).toBe(c.principal);
  }
});

it("does not count estimated principal twice when switching to recorded payments", () => {
  const loan = loanFor([100_000, 1, 8_900_004], "actual");
  const second = loan.schedule[1];
  loan.terms.trackingStart = "2026-02-01";
  loan.payments.push({ ...second, id: "p", paid_on: second.dueDate, due_date: second.dueDate, reversed_on: null });
  for (const scope of shares) {
    const estimated = financeReport([loan], start, first, scope);
    const actual = financeReport([loan], loan.terms.trackingStart, second.dueDate, scope);
    expect(actual.balance).toBe(estimated.balance! - actual.actual.principal);
  }
});
