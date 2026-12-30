import { cents, type Due } from "./ledger";
import { totalPayment, validDay } from "./schedule";

// Tab-separated spreadsheet rows or semicolons allow decimal commas in French.
export function manualRows(text: string): Due[] {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const [dueDate, p, i, s, f, ...rest] = line
        .trim()
        .split(/[;\t]/)
        .map((v) => v.trim());
      if (!validDay(dueDate) || !p || !i || rest.length) throw Error("manualMismatch");
      const row = {
        dueDate,
        principal: cents(p),
        interest: cents(i),
        insurance: cents(s || "0"),
        fees: cents(f || "0"),
      };
      totalPayment(row);
      return row;
    });
}
export function toManual(rows: Due[]) {
  return rows
    .map((r) => [r.dueDate, r.principal / 100, r.interest / 100, r.insurance / 100, r.fees / 100].join(";"))
    .join("\n");
}
