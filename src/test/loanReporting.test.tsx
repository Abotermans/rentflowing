import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Loans from "@/pages/Loans";
import { DebtReport } from "@/components/loans/DebtReport";
import { RepaymentDialog } from "@/components/loans/RepaymentDialog";
import type { LoanStore } from "@/hooks/use-loans";
import { exportToCSV } from "@/lib/exportCsv";
import { money, remainingPayments, type Loan } from "@/lib/loans/ledger";
import { buildSchedule } from "@/lib/loans/schedule";
import { financeReport } from "@/lib/loans/report";

const today = "2026-03-15";
const from = "2026-01-01";
const properties = [{ id: "a", name: "Louise" }, { id: "b", name: "Loi" }];
const store = { today, portfolio: { id: "demo" }, loans: [] as Loan[] };
let locale = "en";
vi.mock("@/hooks/use-loans", () => ({ useLoans: () => store }));
vi.mock("@/components/loans/LoanDocuments", () => ({ LoanDocuments: () => null }));
vi.mock("@/context/AppContext", () => ({ useAppData: () => ({ properties, units: [] }) }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ locale, t: (s: string) => s }) }));
vi.mock("@/lib/exportCsv", () => ({ exportToCSV: vi.fn() }));

function mortgage(id: string, patch: Partial<Loan["terms"]> = {}): Loan {
  const terms: Loan["terms"] = {
    opening: 1_200_000, annualRate: 12, frequency: 1, method: "linear",
    balanceDate: "2025-12-01", firstDue: from, maturity: "2026-12-01",
    fees: 0, insurance: 0, notes: "", imported: false, variable: false,
    ...patch,
  };
  return {
    id, reference: "LN-" + id, label: id, lender: "Bank", currency: "EUR", portfolio_id: "demo",
    status: "active", revision: 1, tracking: "scheduled", payments: [], history: [], terms,
    shares: [{ propertyId: "a", unitId: null, weight: 1, effectiveDate: terms.balanceDate }],
    schedule: buildSchedule(terms),
  };
}
const future = { balanceDate: "2026-06-01", firstDue: "2026-07-01" };
const imported = { ...future, imported: true, startDate: "2020-09-01", opening: 18_500_000 };
const amount = (cents: number) => money(cents, "EUR").replace(/\s/g, " ");
const exportRow = () => {
  fireEvent.click(screen.getByRole("button", { name: "action.export" }));
  return vi.mocked(exportToCSV).mock.calls.at(-1)![2][0];
};

beforeEach(() => {
  vi.clearAllMocks();
  store.today = today;
  store.loans = [];
  locale = "en";
});

it("marks missing history only for the imported interval and initial assets", () => {
  const loan = mortgage("Imported", imported);
  loan.shares.push({ ...loan.shares[0], propertyId: "b", effectiveDate: "2026-08-01" });
  const report = (from: string, to: string, propertyId: string) =>
    financeReport([loan], from, to, { propertyId });
  expect(report(from, today, "a")).toMatchObject({ coverage: "unknown", balance: null, incomplete: true });
  expect(report(from, today, "b")).toMatchObject({ balance: 0, incomplete: false });
  expect(report("2019-01-01", "2020-08-31", "a")).toMatchObject({ coverage: "notStarted", balance: 0 });
  expect(report(from, future.balanceDate, "a")).toMatchObject({ balance: imported.opening, incomplete: true });
  expect(report(future.balanceDate, future.balanceDate, "a")).toMatchObject({ incomplete: false });
  const undrawn = mortgage("Future", future);
  expect(financeReport([undrawn], from, today)).toMatchObject({ coverage: "notStarted", balance: 0 });
  expect(financeReport([loan, undrawn], from, today)).toMatchObject({ coverage: "unknown", balance: null });
  expect(financeReport([{ ...loan, status: "draft" }, { ...loan, status: "cancelled" }], from, today))
    .toMatchObject({ balance: 0, incomplete: false });
});

it.each([["en", "Unknown"], ["fr", "Inconnu"]])("keeps unavailable debt blank in the %s export and labelled in the report", (lang, label) => {
  locale = lang;
  store.today = "2026-08-01";
  store.loans = [mortgage("Imported", imported)];
  render(<MemoryRouter><DebtReport /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(lang === "fr" ? "Fin" : "To"), { target: { value: "15/03/2026" } });
  expect(exportRow().slice(3)).toEqual(["", "", "", "", "", label, ""]);
  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText(/Recorded$|Enregistré$/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /EUR/ }));
  expect(screen.getAllByText(label)).toHaveLength(2);
  expect(screen.queryByText(amount(0))).toBeNull();
});

it("shows the known subtotal without passing it off as the complete balance in CSV or breakdown", () => {
  store.loans = [mortgage("Imported", imported), mortgage("Existing"), mortgage("Future", future)];
  expect(financeReport(store.loans, from, today)).toMatchObject({
    balance: null, knownBalance: 900_000, coverage: "partial", scheduled: { interest: 33_000 },
  });
  render(<MemoryRouter><DebtReport /></MemoryRouter>);
  const cells = exportRow();
  expect(cells[4]).toBe("330.00");
  expect(cells[7]).toBe("");
  expect(cells[8]).toMatch(/Partial.*9000.00/);
  fireEvent.click(screen.getByRole("button", { name: /Loan breakdown/ }));
  const row = (name: string) => within(screen.getByRole("link", { name: new RegExp(name) }).closest("tr")!);
  expect(row("Imported").getByText("Unknown")).toBeTruthy();
  expect(row("Existing").getByText(amount(900_000))).toBeTruthy();
  expect(row("Future").getByText("Not drawn")).toBeTruthy();
  expect(exportRow()).toEqual(cells);
});

it("keeps the old property's YTD interest even when no current loan remains on the list", () => {
  const loan = mortgage("Reassigned");
  loan.shares.push({ ...loan.shares[0], propertyId: "b", effectiveDate: "2026-03-01" });
  store.loans = [loan];
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  const page = render(<MemoryRouter><Loans /></MemoryRouter>);
  const select = (name: string) => {
    fireEvent.keyDown(screen.getByRole("combobox", { name: "All properties" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name }));
  };
  select("Louise");
  const metric = (name: string) => screen.getByText(name).nextElementSibling;
  expect(metric("Scheduled interest YTD")).toHaveTextContent(amount(23_000));
  expect(metric("Active loans")).toHaveTextContent("0 · EUR");
  expect(metric("Due this month")).toHaveTextContent(amount(0));
  expect(screen.queryByRole("link", { name: /Reassigned/ })).toBeNull();
  select("Loi");
  expect(metric("Scheduled interest YTD")).toHaveTextContent(amount(10_000));
  expect(metric("Active loans")).toHaveTextContent("1 · EUR");
  page.unmount();
  render(<MemoryRouter initialEntries={["/reports?property=a"]}><DebtReport /></MemoryRouter>);
  expect(screen.getByText(amount(23_000))).toBeTruthy();
  expect(exportRow()[4]).toBe("230.00");
});

it("retains a former asset's charges alongside an unknown balance", () => {
  const former = mortgage("Former");
  former.shares.push({ ...former.shares[0], propertyId: "b", effectiveDate: "2026-03-01" });
  store.loans = [mortgage("Imported", imported), former];
  render(<MemoryRouter initialEntries={["/reports?property=a"]}><DebtReport /></MemoryRouter>);
  const cells = exportRow();
  expect(cells[4]).toBe("230.00");
  expect(cells[7]).toBe("");
  expect(cells[8]).toContain("Partial");
});

it("checks the peak backdated amount in the repayment dialog before recording", () => {
  const loan = mortgage("Actual", { annualRate: 0 });
  loan.tracking = "actual";
  const row = loan.schedule[0];
  const payment = { ...row, due_date: row.dueDate, paid_on: "2026-01-05", principal: 30_000 };
  loan.payments = [
    { ...payment, id: "original", reversed_on: "2026-02-01" },
    { ...payment, id: "overlap", paid_on: "2026-01-20", reversed_on: null },
  ];
  const record = vi.fn().mockResolvedValue(undefined);
  const dues = [remainingPayments(loan, today).get(row.dueDate)!];
  render(<RepaymentDialog store={{ ...store, record } as unknown as LoanStore}
    loan={loan} dues={dues} onClose={vi.fn()} />);
  const submit = screen.getByRole("button", { name: "Record payment" });
  const date = screen.getByPlaceholderText("DD/MM/YYYY");
  fireEvent.change(date, { target: { value: "10/01/2026" } });
  expect(submit).toBeDisabled();
  expect(screen.getByText(/Maximum:/)).toHaveTextContent(amount(40_000));
  fireEvent.change(date, { target: { value: "01/02/2026" } });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  expect(record).toHaveBeenCalledWith(loan, "2026-02-01", [expect.objectContaining({ principal: 70_000 })]);
});
