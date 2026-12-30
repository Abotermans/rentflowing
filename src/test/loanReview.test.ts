import { it, expect } from "vitest";
import { buildSchedule, totalPayment } from "@/lib/loans/schedule";
import { financeReport, duePortion } from "@/lib/loans/report";
import { balanceOn, type Loan } from "@/lib/loans/ledger";
import { revise } from "@/lib/loans/changes";
import { investment } from "@/lib/loans/value";

const start = "2025-12-01",
  first = "2026-01-01";
function mortgage(amount = 24000000, weights = [1]): Loan {
  const terms: Loan["terms"] = {
    opening: amount,
    annualRate: 3.5,
    balanceDate: start,
    firstDue: first,
    maturity: "2045-12-01",
    method: "annuity",
    frequency: 1,
    fees: 0,
    insurance: 0,
    variable: false,
    imported: false,
    notes: "",
  };
  return {
    id: "l",
    reference: "t",
    label: "test",
    lender: "bank",
    portfolio_id: "p",
    revision: 1,
    currency: "EUR",
    status: "active",
    tracking: "scheduled",
    terms,
    payments: [],
    history: [],
    schedule: buildSchedule(terms),
    shares: weights.map((weight, i) => ({
      propertyId: "p",
      unitId: String(i),
      weight,
      effectiveDate: start,
    })),
  };
}
it("A/H matches an independent integer interest ledger and shows the shortfall", () => {
  const l = mortgage();
  let outstanding = 24000000;
  const annuity = Math.round((outstanding * 35) / 12000 / (1 - (1 + 35 / 12000) ** -240));
  for (const [i, d] of l.schedule.entries()) {
    const interest = Math.floor((outstanding * 35 + 6000) / 12000);
    expect(d.interest).toBe(interest);
    expect(totalPayment(d)).toBe(i === 239 ? 139301 : annuity);
    outstanding -= totalPayment(d) - interest;
  }
  expect(outstanding).toBe(0);
  expect(balanceOn(l, "2026-12-31")).toBe(23156269);
  const month = financeReport([l], first, first);
  expect(month.expense).toBe(70000);
  expect(160000 - 25000 - month.total).toBe(-4190);
  expect(financeReport([l], start, l.terms.maturity).expense).toBe(9405711);
  const result = investment(
    {
      id: "v",
      property_id: "p",
      unit_id: null,
      currency: "EUR",
      valuation: 30000000,
      purchase: 30000000,
      registration: 0,
      notary: 0,
      renovation: 0,
      acquired: start,
      effective_date: start,
      equity: 6000000,
    },
    l.terms.opening,
    135000 * 12,
    first,
  );
  expect(result).toMatchObject({ ltv: 0.8, periodYield: 0.054, netValue: 6000000 });
});
it("B/C/F/I rolls up only financed units, multiple properties and concurrent loans by currency", () => {
  const l = mortgage(50000000, [50, 30, 20]);
  const unit = (unitId: string) => financeReport([l], start, start, { propertyId: "p", unitId }).balance;
  expect(["0", "1", "2", "3", "4"].map(unit)).toEqual([25000000, 15000000, 10000000, 0, 0]);
  const renovation = mortgage(1000000);
  expect(financeReport([l, renovation], start, start, { propertyId: "p", unitId: "0" }).balance).toBe(
    26000000,
  );
  expect(() => financeReport([l, { ...renovation, currency: "GBP" }], start, first)).toThrow(
    "currencyMismatch",
  );
  const cross = { ...l, shares: l.shares.map((s, i) => ({ ...s, propertyId: String(i) })) };
  const net = [200000, 100000, 50000].map(
    (income, i) => income - financeReport([cross], first, first, { propertyId: String(i) }).total,
  );
  expect(net.reduce((a, b) => a + b)).toBe(350000 - totalPayment(l.schedule[0]));
});
it("E excludes pre-import periods and uses 144 remaining payments", () => {
  const l = mortgage(18500000);
  l.terms = { ...l.terms, imported: true, original: 30000000, maturity: "2037-12-01" };
  l.schedule = buildSchedule(l.terms);
  expect(l.schedule).toHaveLength(144);
  expect(balanceOn(l, "2025-11-30")).toBeNull();
  expect(balanceOn(l, start)).toBe(18500000);
  expect(financeReport([l], start, l.terms.maturity).actual.principal).toBe(0);
});
it("G preserves paid instalments through rate, extra principal, extension and split changes", () => {
  const l = mortgage();
  l.tracking = "actual";
  l.payments = l.schedule
    .slice(0, 3)
    .map((d, i) => ({ ...d, id: String(i), paid_on: d.dueDate, due_date: d.dueDate, reversed_on: null }));
  const initial = financeReport([l], start, "2026-03-31", { propertyId: "p" });
  for (const [i, input] of (
    [
      { kind: "rate", rate: 4 },
      { kind: "prepayment", amount: 123000 },
      { kind: "extension", periods: 6 },
    ] as const
  ).entries()) {
    const index = 3 + i;
    const change = revise(l, { ...input, date: l.schedule[index].dueDate });
    if (change.kind === "allocation") throw Error();
    l.schedule = [...l.schedule.slice(0, index), ...change.schedule];
    l.terms.annualRate = 4;
  }
  l.shares.push({ ...l.shares[0], propertyId: "q", effectiveDate: "2026-07-01" });
  expect(l.schedule).toHaveLength(246);
  expect(l.schedule.reduce((a, r) => a + r.principal, 0)).toBe(24000000);
  expect(financeReport([l], start, "2026-03-31", { propertyId: "p" })).toEqual(initial);
  expect(financeReport([l], "2026-07-01", "2026-12-31", { propertyId: "p" }).total).toBe(0);
});
it("J never assigns a negative remainder or payment to a unit as cumulative payments increase", () => {
  const l = mortgage(100000, [5, 3, 1]);
  l.tracking = "actual";
  const row = { ...l.schedule[0], principal: 5, interest: 0 };
  l.schedule = [row];
  const prior = [0, 0, 0];
  for (let i = 1; i <= 5; i++) {
    l.payments.push({
      ...row,
      id: String(i),
      due_date: first,
      paid_on: first,
      reversed_on: null,
      principal: 1,
    });
    let sum = 0;
    for (let j = 0; j < 3; j++) {
      const scope = { propertyId: "p", unitId: String(j) };
      const paid = financeReport([l], start, first, scope).actual.principal;
      const remaining = duePortion(l, row, { ...row, principal: 5 - i }, scope);
      expect(remaining).toBeGreaterThanOrEqual(0);
      expect(paid).toBeGreaterThanOrEqual(prior[j]);
      prior[j] = paid;
      sum += remaining;
    }
    expect(sum).toBe(5 - i);
  }
});
it("J reconciles a single cent and rejects out-of-range bank terms", () => {
  const { terms } = mortgage();
  for (const method of ["linear", "annuity"] as const) {
    const rows = buildSchedule({ ...terms, annualRate: 0, method, opening: 1 });
    expect(rows.at(-1)?.principal).toBe(1);
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(1);
  }
  expect(() => buildSchedule({ ...terms, annualRate: 101 })).toThrow("invalidRate");
  expect(() => buildSchedule({ ...terms, method: "manual", manual: Array(1201).fill({}) })).toThrow(
    "manualMismatch",
  );
});
it("reconciles 300 loans over 72000 instalments", () => {
  const base = mortgage();
  const loans = Array.from({ length: 300 }, (_, i) => ({
    ...base,
    id: String(i),
    shares: [{ ...base.shares[0], unitId: String(i) }],
    schedule: base.schedule.map((d) => ({ ...d })),
  }));
  const before = performance.now();
  const total = financeReport(loans, start, base.terms.maturity);
  console.info("300-loan rollup ms", performance.now() - before);
  expect(total.total).toBe(33405711 * 300);
});
