import { DebtReport } from "@/components/loans/DebtReport";
import { exportToCSV } from "@/lib/exportCsv";
import { money } from "@/lib/loans/ledger";
import { loanSaveMessage, saveFailure } from "@/lib/saveFailure";
import { it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LoanDialog } from "@/components/loans/LoanDialog";
import type { LoanStore } from "@/hooks/use-loans";
import type { Loan } from "@/lib/loans/ledger";
import { duePortion, financeReport } from "@/lib/loans/report";

vi.mock("@/context/AppContext", () => ({
  useAppData: () => ({
    properties: [{ id: "p", portfolioId: "demo", name: "Louise", currencyCode: "EUR" }],
    units: [
      { id: "u", propertyId: "p", unitCode: "A1" },
      { id: "v", propertyId: "p", unitCode: "A2" },
    ],
  }),
}));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ locale: "en", t: (s: string) => s }) }));

it("keeps the form after failed activation, retries the same ID and splits across both units", async () => {
  const save = vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce(undefined);
  const close = vi.fn();
  const store = {
    today: "2026-01-01",
    portfolio: { id: "demo", default_currency: "EUR" },
    loans: [],
    save,
  } as unknown as LoanStore;
  render(
    <MemoryRouter>
      <LoanDialog store={store} onClose={close} />
    </MemoryRouter>,
  );
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("Next");
  expect(screen.getAllByText("Required field").length).toBeGreaterThan(0);
  for (const [label, value] of [
    [/Loan name/, "Louise mortgage"],
    [/Lender/, "Bank"],
    [/Loan amount/, "120000"],
    [/Annual nominal/, "3,5"],
  ] as const) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  click("Next");
  click("Choose units · Louise (0/2)");
  fireEvent.click(screen.getByLabelText("A1"));
  fireEvent.click(screen.getByLabelText("A2"));
  click("Back");
  // Radix scrolls the focused option into view; jsdom has no layout engine.
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  const choose = async (label: string, option: string) => {
    const trigger = screen.getByRole("combobox", { name: label });
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: option }));
    expect(trigger).toHaveTextContent(option);
  };
  fireEvent.click(screen.getByText("Additional settings"));
  await choose("Tracking", "Recorded payments");
  await choose("Repayment", "Equal principal");
  await choose("Frequency", "Quarterly");
  await choose("Frequency", "Monthly");
  await choose("Currency", "GBP");
  click("Next");
  expect(screen.getByText("No property in this currency.")).toBeTruthy();
  expect(screen.queryByText(/Louise · A1/)).toBeNull();
  click("Back");
  fireEvent.click(screen.getByText("Additional settings"));
  await choose("Currency", "EUR");
  click("Next");
  click("Choose units · Louise (0/2)");
  fireEvent.click(screen.getByLabelText("A1"));
  fireEvent.click(screen.getByLabelText("A2"));
  expect(screen.queryByText("Floor area")).toBeNull();
  expect((screen.getByLabelText("Louise") as HTMLInputElement).indeterminate).toBe(true);
  const units = screen.getByRole("button", { name: /Choose units · Louise/ });
  expect(screen.queryByText("Split by unit")).toBeNull();
  expect(units.getAttribute("aria-expanded")).toBe("true");
  expect((screen.getByLabelText("A1") as HTMLInputElement).checked).toBe(true);
  await choose("Distribution", "Custom percentages");
  expect(screen.getByRole("textbox", { name: "Louise · A1" })).toHaveValue("50");
  await choose("Distribution", "Equally");
  click("Next");
  expect(screen.getByRole("table", { name: "Loan allocation" })).toHaveTextContent("100%");
  expect(screen.getByText("Louise · A1")).toBeTruthy();
  expect(screen.getByText("Louise · A2")).toBeTruthy();
  click("Activate loan");
  await screen.findByText(/Could not save/);
  expect(close).not.toHaveBeenCalled();
  click("Activate loan");
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0]).toBe(save.mock.calls[1][0]);
  const loan = save.mock.calls[1][2];
  expect(loan.schedule).toHaveLength(240);
  expect(loan.shares).toHaveLength(2);
  expect(loan.terms.annualRate).toBe(3.5);
});

it("prevents a stale draft from being resubmitted and lets the user explicitly reload", async () => {
  const save = vi.fn().mockRejectedValue({ code: "P0001", message: "staleOrLocked" });
  const reload = vi.fn();
  const close = vi.fn();
  const draft = {
    id: "draft", revision: 2, reference: "QA", label: "Mortgage", lender: "Bank", status: "draft",
    currency: "EUR", shares: [{ propertyId: "p", unitId: "u", weight: 1 }],
    terms: { opening: 120000, annualRate: 0, balanceDate: "2026-01-01", firstDue: "2026-02-01",
      maturity: "2027-01-01", frequency: 1, method: "annuity" },
  } as Loan;
  const store = { portfolio: { id: "demo" }, loans: [draft], today: "2026-01-01", save, reload } as unknown as LoanStore;
  render(<MemoryRouter><LoanDialog store={store} loan={draft} onClose={close} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/Lender/), { target: { value: "Local edit" } });
  fireEvent.click(screen.getByRole("button", { name: /3 Review/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/loan has changed/);
  expect(screen.queryByRole("button", { name: "Activate loan" })).toBeNull();
  expect(reload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /1 Loan details/ }));
  expect(screen.getByLabelText(/Lender/)).toHaveValue("Local edit");
  fireEvent.click(screen.getByRole("button", { name: "Reload loan" }));
  expect(save).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledOnce();
  expect(reload).toHaveBeenCalledOnce();
});

it.each([
  ["57014", "timed out", "délai"],
  ["55P03", "in progress", "en cours"],
  ["40001", "loan has changed", "emprunt a changé"],
  ["23505", "already in use", "déjà utilisée"],
  ["42501", "permission", "ne pouvez pas"],
  ["23514", "connection", "connexion"],
])("provides localized guidance without leaking database details for %s", (code, en, fr) => {
  const reason = saveFailure({ code, message: "internal detail" });
  expect(loanSaveMessage(reason, false)).toContain(en);
  expect(loanSaveMessage(reason, true)).toContain(fr);
  expect(loanSaveMessage(reason, false)).not.toContain("internal detail");
});

const dueDate = "2026-02-01";
const loan = {
  currency: "EUR",
  status: "active",
  tracking: "actual",
  history: [],
  terms: { opening: 10000, balanceDate: "2026-01-01" },
  shares: ["a", "b"].map((unitId) => ({ unitId, propertyId: "p", weight: 1, effectiveDate: "2026-01-01" })),
  schedule: [{ dueDate, principal: 10000, interest: 101, insurance: 10, fees: 21 }],
  payments: [1, 2].map((n) => ({
    id: String(n),
    due_date: dueDate,
    paid_on: "2026-02-0" + n,
    principal: 1,
    interest: 0,
    fees: 0,
    insurance: 0,
    reversed_on: null,
  })),
} as unknown as Loan;

it("reconciles partial repayments within and across report windows without losing cents", () => {
  const totals = (unitId?: string, start = dueDate, end = "2026-02-28") =>
    financeReport([loan], start, end, { propertyId: "p", unitId });
  expect(totals().total).toBe(10132);
  expect(totals().expense).toBe(132);
  expect(totals().balance).toBe(9998);
  expect(totals("a").total + totals("b").total).toBe(totals().total);
  expect(totals("a").actual.principal).toBe(1);
  expect(totals("b", "2026-02-02").actual.principal).toBe(1);
  expect(totals("a", dueDate, dueDate).actual.principal).toBe(1);
});
it("reconciles forecast amounts with payments made before the first due date under a new split", () => {
  const updated = {
    ...loan,
    shares: [...loan.shares, ...loan.shares.map((s) => ({ ...s, propertyId: "q", effectiveDate: dueDate }))],
    payments: [{ ...loan.payments[0], paid_on: "2026-01-30" }],
  };
  const scheduled = loan.schedule[0];
  for (const unitId of ["a", "b"]) {
    const scope = { propertyId: "q", unitId };
    const early = financeReport([updated], "2026-01-01", "2026-01-31", scope);
    const unpaid = duePortion(updated, scheduled, { ...scheduled, principal: 9999 }, scope);
    expect(early.balance).toBe(0);
    expect(unpaid + early.actual.principal).toBe(financeReport([updated], dueDate, dueDate, scope).total);
  }
});
it("never redistributes past instalments and never double counts a building", () => {
  const updated = {
    ...loan,
    shares: [...loan.shares, { propertyId: "q", unitId: null, effectiveDate: "2026-02-02", weight: 1 }],
  };
  const get = (propertyId: string, unitId?: string) =>
    financeReport([updated], dueDate, "2026-03-01", { propertyId, unitId });
  expect(get("p").total).toBe(10132);
  expect(get("p").balance).toBe(0);
  expect(get("q").balance).toBe(9998);
  expect(get("q", "other").balance).toBe(0);
  expect(get("q").total).toBe(0);
  expect(() => financeReport([loan, { ...loan, currency: "GBP" }], dueDate, dueDate)).toThrow(
    "currencyMismatch",
  );
});

vi.mock("@/lib/exportCsv", () => ({ exportToCSV: vi.fn() }));
vi.mock("@/hooks/use-loans", () => ({
  useLoans: () => ({
    today: "2026-02-28",
    loans: ["EUR", "EUR", "GBP"].map((currency, index) => ({
      ...loan,
      id: String(index),
      label: "Mortgage " + index,
      reference: "LN-" + index,
      currency,
    })),
  }),
}));

it("explains scoped payments by loan without mixing currencies or duplicating CSV rows", () => {
  render(
    <MemoryRouter initialEntries={["/reports?property=p&unit=a"]}>
      <DebtReport />
    </MemoryRouter>,
  );
  const download = screen.getByRole("button", { name: "action.export" });
  fireEvent.click(download);
  const control = screen.getByRole("button", { name: /Loan breakdown.*EUR/ });
  fireEvent.click(control);
  expect(control.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("link", { name: /Mortgage 0/ }).getAttribute("href")).toBe("/loans/0");
  expect(screen.queryByText("Mortgage 2")).toBeNull();
  const share = financeReport([loan], "2026-01-01", "2026-02-28", { propertyId: "p", unitId: "a" }).total;
  expect(screen.getAllByText(money(share, "EUR").replace(/\s/g, " "))).toHaveLength(2);
  expect(screen.getByText(money(share * 2, "EUR").replace(/\s/g, " "))).toBeTruthy();
  fireEvent.click(download);
  const calls = vi.mocked(exportToCSV).mock.calls;
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[1][2]).toHaveLength(2);
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Period" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: "12-month outlook" }));
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: /Loan breakdown.*GBP/ })[0]);
  expect(screen.getAllByRole("link")).toHaveLength(1);
});
