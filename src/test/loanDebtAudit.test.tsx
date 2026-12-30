import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Loans from "@/pages/Loans";
import { DebtReport } from "@/components/loans/DebtReport";
import { LoanChangeDialog } from "@/components/loans/LoanChangeDialog";
import type { LoanStore } from "@/hooks/use-loans";
import { exportToCSV } from "@/lib/exportCsv";
import { money, type Loan } from "@/lib/loans/ledger";
import { nextDueInScope } from "@/lib/loans/report";
import { buildSchedule } from "@/lib/loans/schedule";

const properties = [{ id: "a", name: "Building A" }, { id: "b", name: "Building B" }];
const store = { portfolio: { id: "demo" }, today: "", loans: [] as Loan[], change: vi.fn() };
vi.mock("@/hooks/use-loans", () => ({ useLoans: () => store }));
vi.mock("@/context/AppContext", () => ({ useAppData: () => ({ properties, units: [] }) }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ locale: "en", t: (s: string) => s }) }));
vi.mock("@/components/loans/LoanDocuments", () => ({ LoanDocuments: () => null }));
vi.mock("@/lib/exportCsv", () => ({ exportToCSV: vi.fn() }));

const terms: Loan["terms"] = {
  opening: 1_200_000, annualRate: 12, frequency: 1, method: "linear",
  balanceDate: "2024-12-01", firstDue: "2025-01-01", maturity: "2025-12-01",
  insurance: 0, fees: 0, imported: false, variable: false, notes: "",
};
const share = (propertyId: string, effectiveDate: string) => ({ propertyId, effectiveDate, unitId: null, weight: 1 });
const amount = (n: number) => money(n, "EUR").replace(/\s/g, " ");
const choose = (trigger: HTMLElement, name: string) => {
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name }));
};

beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  store.today = "2025-01-01";
  store.loans = [{
    id: "loan", reference: "LN", label: "Mortgage", lender: "Bank", currency: "EUR", portfolio_id: "demo",
    revision: 1, status: "active", tracking: "scheduled", terms, schedule: buildSchedule(terms),
    payments: [], history: [], shares: [share("a", terms.balanceDate)],
  }];
});
afterEach(() => { vi.unstubAllGlobals(); });

it.each([["active", "Estimated"], ["repaid", "Recorded"]] as const)(
  "12: labels a %s loan after maturity consistently in totals, breakdown and CSV", (status, tracking) => {
    store.today = "2026-01-15";
    const loan = store.loans[0];
    loan.status = status;
    if (status === "repaid") loan.history.push({ kind: "close", date: terms.maturity, created: store.today });
    render(<MemoryRouter><DebtReport /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Loan breakdown/ }));
    expect(screen.getAllByRole("cell", { name: tracking })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "action.export" }));
    expect(vi.mocked(exportToCSV).mock.calls[0][2][0].slice(7)).toEqual(["0.00", tracking, "0.00"]);
  },
);

it("11: warns about quarantined schedules in debt totals, detail and export", () => {
  store.loans[0].revisionBlocked = true;
  render(<MemoryRouter><DebtReport /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /Loan breakdown/ }));
  const tracking = "Estimated · Check schedule";
  expect(screen.getAllByRole("cell", { name: tracking })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "action.export" }));
  expect(vi.mocked(exportToCSV).mock.calls[0][2][0][8]).toBe(tracking);
});

it("12: keeps estimated provenance on a partial known subtotal in the table and export", () => {
  store.today = "2026-03-15";
  const imported = { ...terms, imported: true, startDate: "2020-01-01",
    balanceDate: "2026-02-01", firstDue: "2026-03-01", maturity: "2026-12-01" };
  store.loans.push({ ...store.loans[0], id: "import", terms: imported,
    shares: [share("a", imported.balanceDate)], schedule: buildSchedule(imported) });
  render(<MemoryRouter><DebtReport /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("To"), { target: { value: "15/01/2026" } });
  const tracking = "Partial · Estimated · known balance: 0.00";
  expect(screen.getByRole("cell", { name: tracking })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "action.export" }));
  expect(vi.mocked(exportToCSV).mock.calls[0][2][0].slice(7)).toEqual(["", tracking, "0.00"]);
});

function renderLoans(width: number) {
  vi.stubGlobal("ResizeObserver", class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (target.querySelector('a[href="/loans/loan"]')) {
        this.callback([{ target, contentRect: { width } } as ResizeObserverEntry], this);
      }
    }
    disconnect() {}
    unobserve() {}
  });
  const view = render(<MemoryRouter><Loans /></MemoryRouter>);
  const filter = (name: string) => choose(screen.getByRole("combobox", { name: "All properties" }), name);
  const row = () => {
    const link = screen.getByRole("link", { name: /Mortgage/ });
    return width < 1000 ? link : link.closest("tr")!;
  };
  expect(!!screen.queryByRole("table")).toBe(width >= 1000);
  return { view, filter, row };
}

it.each([390, 1280])("17: lists the incoming property's payment before the transfer at %i px", (width) => {
  store.today = "2025-02-15";
  const loan = store.loans[0];
  loan.tracking = "actual";
  loan.terms = { ...terms, firstDue: "2025-01-20", maturity: "2025-12-20" };
  loan.schedule = buildSchedule(loan.terms);
  loan.shares.push(share("b", "2025-02-20"));
  const { filter, row } = renderLoans(width);
  filter("Building B");
  expect(screen.getByText("Due this month").nextElementSibling).toHaveTextContent(amount(111_000));
  expect(screen.getByText("Active loans").nextElementSibling).toHaveTextContent("0 · EUR");
  expect(row()).toHaveTextContent("Building B");
  expect(row()).toHaveTextContent("20/02/2025");
  expect(row()).toHaveTextContent(amount(111_000));
  expect(row()).not.toHaveTextContent("20/01/2025");
});

it.each([390, 1280])("17: shows each property's own overdue instalment at %i px", (width) => {
  store.today = "2025-02-15";
  const loan = store.loans[0];
  loan.tracking = "actual";
  loan.shares.push(share("b", "2025-02-01"));
  const { view, filter, row } = renderLoans(width);
  filter("Building B");
  expect(row()).toHaveTextContent("01/02/2025");
  expect(row()).toHaveTextContent(amount(111_000));
  expect(row()).not.toHaveTextContent("01/01/2025");
  filter("Building A");
  expect(row()).toHaveTextContent("01/01/2025");
  expect(row()).toHaveTextContent(amount(112_000));
  expect(row()).toHaveTextContent("Building A");
  loan.payments.push({ ...loan.schedule[0], due_date: terms.firstDue, paid_on: store.today, id: "p", reversed_on: null });
  view.rerender(<MemoryRouter><Loans /></MemoryRouter>);
  expect(screen.queryByRole("link", { name: /Mortgage/ })).toBeNull();
});

it("17: skips an already paid share, not the other property's last cent, and respects reversal dates", () => {
  const loan = store.loans[0];
  loan.tracking = "actual";
  loan.shares.push(share("b", terms.balanceDate));
  loan.payments.push({
    ...loan.schedule[0], id: "almost", paid_on: terms.firstDue, due_date: terms.firstDue,
    principal: 99_999, reversed_on: "2025-02-16",
  });
  const due = (propertyId: string, date = "2025-02-15") => nextDueInScope(loan, date, { propertyId });
  expect(due("a")).toEqual({ dueDate: "2025-02-01", amount: 55_500 });
  expect(due("b")).toEqual({ dueDate: terms.firstDue, amount: 1 });
  expect(due("a", "2025-02-16")).toEqual({ dueDate: terms.firstDue, amount: 56_000 });
  expect(due("b", "2025-02-16")).toEqual({ dueDate: terms.firstDue, amount: 56_000 });
});

it("17: never shows another property's future payment or inferred historical arrears", () => {
  const loan = store.loans[0];
  const february = "2025-02-01";
  loan.shares.push(share("b", february));
  expect(nextDueInScope(loan, terms.firstDue, { propertyId: "a" })).toBeUndefined();
  loan.tracking = "actual";
  loan.terms = { ...terms, trackingStart: february };
  expect(nextDueInScope(loan, "2025-02-15", { propertyId: "a" })).toBeUndefined();
  expect(nextDueInScope(loan, "2025-02-15")).toEqual({ dueDate: february, amount: 111_000 });
});

function openChange(kind: string) {
  render(<LoanChangeDialog loan={store.loans[0]} store={store as unknown as LoanStore} onClose={vi.fn()} />);
  choose(screen.getAllByRole("combobox")[0], kind);
  return screen.getByRole("button", { name: "Review" });
}

it.each([["Pay off", "payoff"], ["Pay off to refinance", "refinance"]])(
  "18: %s requires a deliberate date choice at or after the last allocation", async (label, kind) => {
    const loan = store.loans[0];
    loan.shares.push(share("b", "2025-11-01"), share("a", "2025-06-01"));
    const review = openChange(label);
    expect(review).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/allocation.*01\/11\/2025/i);
    expect(screen.queryByText("Remaining interest")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use 01/11/2025" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(review).toBeEnabled();
    fireEvent.click(review);
    expect(store.change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(store.change).toHaveBeenCalledWith(loan, expect.objectContaining({
      kind, date: "2025-11-01", schedule: [expect.objectContaining({ principal: 200_000 })],
    })));
  },
);

it.each(["Pay off", "Pay off to refinance"])("18: %s cannot roll forward while confirming", async (label) => {
  store.today = "2025-11-01";
  const loan = store.loans[0];
  loan.shares.push(share("b", store.today));
  const dialog = () => <LoanChangeDialog loan={loan} store={store as unknown as LoanStore} onClose={vi.fn()} />;
  const view = render(dialog());
  choose(screen.getAllByRole("combobox")[0], label);
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  store.today = "2025-11-02";
  view.rerender(dialog());
  expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(/review.*again/i);
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(store.change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(store.change).toHaveBeenCalledWith(loan, expect.objectContaining({
    date: "2025-12-01", schedule: [expect.objectContaining({ principal: 100_000 })],
  })));
});

it("11: explains why a custom payment requires an explicit bank schedule to recast", () => {
  const loan = store.loans[0];
  loan.terms = { ...terms, method: "annuity", paymentOverride: 50_000 };
  loan.schedule = buildSchedule(loan.terms);
  expect(openChange("Extend term")).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(/fixed payment.*Bank schedule/);
});

it("11: explains why a deferral cannot replace an already committed extra payment", () => {
  store.loans[0].history.push({ kind: "prepayment", date: terms.firstDue, created: store.today, amount: 200_000 });
  expect(openChange("Defer principal")).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(/extra principal payment.*later/i);
  expect(store.change).not.toHaveBeenCalled();
});

it("18: a bank schedule can start before the allocation, but cannot end before it", () => {
  store.loans[0].shares.push(share("b", "2025-11-15"));
  const review = openChange("Bank schedule");
  expect(review).toBeEnabled();
  const manual = screen.getByLabelText(/Bank schedule/, { selector: "textarea" });
  fireEvent.change(manual, { target: { value: "2025-01-01;12000;120" } });
  expect(screen.getByRole("alert")).toHaveTextContent("15/11/2025");
  expect(review).toBeDisabled();
  fireEvent.change(manual, { target: { value: "2025-01-01;1000;120\n2025-11-15;11000;110" } });
  expect(review).toBeEnabled();
});
