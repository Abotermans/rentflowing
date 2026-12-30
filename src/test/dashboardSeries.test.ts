import { describe, expect, it } from "vitest";
import { buildDashboardSeries, shiftDashboardMonth } from "@/lib/dashboardSeries";
import type { CashReceipt, ReceivableItem } from "@/types/receivables";

const due = (overrides: Partial<ReceivableItem> = {}) => ({ dueDate: "2026-12-01", currencyCode: "EUR", expectedAmount: 100, status: "open", itemType: "rent", ...overrides }) as ReceivableItem;
const receipt = (overrides: Partial<CashReceipt> = {}) => ({ paymentDate: "2026-12-02", currencyCode: "EUR", amountReceived: 50, status: "matched", ...overrides }) as CashReceipt;

describe("dashboard cash-view series", () => {
  it("returns seven months in order across years, including empty months", () => {
    const series = buildDashboardSeries([], [], "2027-02", "EUR");
    expect(series.map(row => row.month)).toEqual(["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(series.every(row => row.due === 0 && row.received === 0)).toBe(true);
  });
  it("uses due dates, not service months; excludes cancelled and guarantee receivables", () => {
    const rows = [due({ periodMonth: "2027-01" }), due({ status: "cancelled" }), due({ itemType: "deposit" }), due({ itemType: "guarantee" })];
    expect(buildDashboardSeries(rows, [], "2026-12", "EUR")[6].due).toBe(100);
  });
  it("never combines currencies and normalizes currency codes", () => {
    const result = buildDashboardSeries([due(), due({ currencyCode: "GBP", expectedAmount: 500 })], [receipt(), receipt({ currencyCode: "GBP", amountReceived: 1000 })], "2026-12", "eur")[6];
    expect(result).toEqual({ month: "2026-12", due: 100, received: 50 });
  });
  it("excludes reversed/refunded/exception and invalid receipt amounts", () => {
    const rows = [receipt(), ...["reversed", "refunded", "exception"].map(status => receipt({ status: status as CashReceipt["status"] })), receipt({ amountReceived: -5 }), receipt({ amountReceived: NaN })];
    expect(buildDashboardSeries([], rows, "2026-12", "EUR")[6].received).toBe(50);
  });
  it("rounds decimal sums and does not invent cash for historical paid receivables", () => {
    const result = buildDashboardSeries([due({ expectedAmount: 0.1, status: "paid" }), due({ expectedAmount: 0.2 })], [], "2026-12", "EUR")[6];
    expect(result.due).toBe(0.3);
    expect(result.received).toBe(0);
  });
  it("rejects malformed months instead of silently shifting them", () => {
    expect(() => shiftDashboardMonth("2026-13", 1)).toThrow();
    expect(shiftDashboardMonth("2026-12", 1)).toBe("2027-01");
  });
});
