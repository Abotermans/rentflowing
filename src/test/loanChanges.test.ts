import { it, expect } from "vitest";
import { type Loan, balanceOn } from "@/lib/loans/ledger";
import { revise, type Revision } from "@/lib/loans/changes";
import { buildSchedule } from "@/lib/loans/schedule";
import { manualRows, toManual } from "@/lib/loans/manual";

const terms: Loan["terms"] = {
  balanceDate: "2025-12-31",
  firstDue: "2026-01-31",
  maturity: "2026-12-31",
  opening: 1200000,
  annualRate: 6,
  method: "linear",
  frequency: 1,
  fees: 150,
  insurance: 200,
  notes: "",
  variable: false,
  imported: false,
};
const schedule = buildSchedule(terms);
const loan: Loan = {
  id: "test",
  label: "test",
  currency: "EUR",
  reference: "test",
  lender: "bank",
  portfolio_id: "p",
  revision: 1,
  tracking: "scheduled",
  status: "active",
  schedule,
  terms,
  shares: [],
  payments: [],
  history: [],
};
const date = "2026-02-28";
const run = (input: Omit<Revision, "date">) => {
  const change = revise(loan, { ...input, date });
  if (change.kind === "allocation") throw Error();
  return change.schedule;
};
it("keeps the original month-end anchor across rate changes and holidays", () => {
  const rate = run({ kind: "rate", rate: 3 });
  expect(rate[0].interest).toBe(2750);
  expect(rate[1].dueDate).toBe("2026-03-31");
  const holiday = run({ kind: "holiday", periods: 2 });
  expect(holiday).toHaveLength(13);
  expect(holiday[0]).toMatchObject({ principal: 0, interest: 5500, fees: 150, insurance: 200 });
  expect(holiday.at(-1)?.dueDate).toBe("2027-02-28");
  expect(run({ kind: "extension", periods: 2 })[0].principal).toBeLessThan(100000);
});
it("handles an extra payment, additional borrowing, payoff, fees and a bank schedule", () => {
  const extra = run({ kind: "prepayment", amount: 200000 });
  expect(extra[0].principal).toBe(300000);
  expect(extra[1].interest).toBe(4000);
  expect(() => run({ kind: "prepayment", amount: 1000000 })).toThrow("payoff");
  const draw = run({ kind: "drawdown", amount: 200000 });
  expect(draw[1].interest).toBe(6000);
  const updated = {
    ...loan,
    schedule: [schedule[0], ...draw],
    history: [{ date, created: date, kind: "drawdown", amount: 200000 }],
  };
  expect(balanceOn(updated, "2026-02-27")).toBe(1100000);
  expect(balanceOn(updated, date)).toBe(1200000);
  expect(balanceOn(updated, terms.maturity)).toBe(0);
  for (const kind of ["payoff", "refinance"] as const) {
    const payoff = run({ kind });
    expect(payoff).toHaveLength(1);
    expect(payoff[0].principal).toBe(1100000);
  }
  expect(run({ kind: "fees", insurance: 100, fees: 0 })[0]).toMatchObject({ insurance: 100, fees: 0 });
  expect(run({ kind: "manual", manual: manualRows(toManual(schedule.slice(1))) })).toEqual(schedule.slice(1));
  expect(manualRows("2026-02-28\t123,45\t1,11")[0].principal).toBe(12345);
});
it("refuses to rewrite any previously paid line even after a reversal", () => {
  expect(() =>
    revise(
      {
        ...loan,
        payments: [{ ...schedule[2], id: "p", due_date: "2026-03-31", paid_on: date, reversed_on: date }],
      },
      { kind: "payoff", date },
    ),
  ).toThrow("locked");
});
it("restores January's intended day after the short first February", () => {
  const rows = buildSchedule({
    ...terms,
    balanceDate: "2026-01-30",
    firstDue: date,
    maturity: "2027-01-30",
    anchorAtOpening: true,
  });
  expect(rows[1].dueDate).toBe("2026-03-30");
  expect(rows.at(-1)?.dueDate).toBe("2027-01-30");
});
