import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DateInput } from "@/components/shared/DateInput";
import { MonthInput } from "@/components/shared/MonthInput";

vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ locale: "fr" }) }));

it("keeps typed dates in sync with calendar limits and formats eight digits", () => {
  function Field() {
    const [day, setDay] = useState("2028-02-28");
    return (
      <>
        <DateInput value={day} min="2028-02-27" max="2028-02-29" onChange={setDay} />
        <output>{day}</output>
      </>
    );
  }
  render(<Field />);
  const input = screen.getByRole("textbox");
  for (const value of ["01/03/2028", "26/02/2028", "30/02/2028"]) {
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    expect(input).toHaveValue(value);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  }
  fireEvent.change(input, { target: { value: "29022028" } });
  expect(input).toHaveValue("29/02/2028");
  expect(screen.getByRole("status")).toHaveTextContent("2028-02-29");
  fireEvent.click(screen.getByRole("button", { name: "Choisir une date" }));
  expect(screen.getByText("février 2028")).toBeInTheDocument();
  fireEvent.click(screen.getByText("27"));
  expect(input).toHaveValue("27/02/2028");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("selects a month across years without introducing a day", () => {
  const change = vi.fn();
  render(<MonthInput label="Période" value="2026-12" onChange={change} />);
  fireEvent.click(screen.getByRole("button", { name: "Période" }));
  fireEvent.click(screen.getByRole("button", { name: "Année suivante" }));
  fireEvent.click(screen.getByText("janv."));
  expect(change).toHaveBeenCalledWith("2027-01");
  expect(screen.queryByRole("dialog")).toBeNull();
});
