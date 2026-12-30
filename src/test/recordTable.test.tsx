import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RecordTable } from "@/components/shared/RecordTable";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ t: (k: string) => k }) }));

it("shows key fields on mobile and preserves secondary fields, links and authorized actions", () => {
  const edit = vi.fn();
  render(
    <RecordTable summary={["name", "status", "reference", "rent"]}>
      <TableHeader>
        <TableRow>
          {["reference", "name", "status", "rent", "charges"].map(key =>
            <SortableTableHead key={key} sortKey={key} sort={{ key: "rent", dir: "asc" }} onSort={vi.fn()}>{key}</SortableTableHead>)}
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow key="1">
          <TableCell>A01</TableCell>
          <TableCell><a href="/units/1">Parking</a></TableCell>
          <TableCell>Vacant</TableCell>
          <TableCell>100 EUR</TableCell>
          <TableCell>15 EUR</TableCell>
          <TableCell><button onClick={edit}>Edit</button></TableCell>
        </TableRow>
      </TableBody>
    </RecordTable>
  );
  expect(screen.getByRole("link", { name: "Parking" })).toHaveAttribute("href", "/units/1");
  expect(screen.getByText("100 EUR")).toBeVisible();
  expect(screen.queryByText("15 EUR")).toBeNull();
  const toggle = screen.getByRole("button", { name: "list.details" });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("15 EUR")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(edit).toHaveBeenCalledOnce();
  fireEvent.click(toggle);
  expect(screen.queryByText("15 EUR")).toBeNull();
});
