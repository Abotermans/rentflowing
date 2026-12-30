import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localTodayISO } from "@/lib/calendarToday";

const mock = vi.hoisted(() => ({ from: vi.fn(), toast: vi.fn(), update: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mock.from } }));
vi.mock("@/context/PortfolioContext", () => ({
  usePortfolio: () => ({ currentPortfolioId: "A", currentPortfolio: { id: "A", role: "editor" }, loading: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));

import { AppProvider, useAppData } from "@/context/AppContext";
import { OverrideProvider } from "@/context/OverrideContext";
import { SettingsProvider } from "@/context/SettingsContext";
import TenantDetail from "@/pages/TenantDetail";
import MaintenanceDetail from "@/pages/MaintenanceDetail";

const initial = "2026-01-01T00:00:00.000001Z";
const version = (n: number) => "2026-01-02T00:00:00.00000" + n + "Z";
type Row = Record<string, string | null>;
let rows: Record<string, Row>;

beforeEach(() => {
  vi.clearAllMocks();
  rows = {
    properties: { id: "p", portfolio_id: "A", name: "Example" },
    units: { id: "u", property_id: "p", unit_code: "1" },
    maintenance_tickets: {
      id: "ticket", portfolio_id: "A", property_id: "p", unit_id: "u", title: "Replace tap", category: "general",
      status: "open", created_date: "2026-01-01", priority: "medium", completed_date: null,
      internal_notes: "Initial", resident_visible_notes: "", description: "", updated_at: initial,
    },
    tenants: {
      id: "tenant", portfolio_id: "A", first_name: "Test", last_name: "Tenant", kind: "individual",
      status: "applicant", notes: "Initial", created_at: initial, updated_at: initial,
    },
  };
  // Keep the real provider, repository conversion and update acknowledgement.
  // Only emulate PostgREST filtering and server-generated versions.
  mock.from.mockImplementation((table: string) => ({
    select: () => {
      const predicates: Row = {};
      const query = {
        eq(key: string, value: string) { predicates[key] = value; return query; },
        order: () => ({ range: async () => ({ data: rows[table] ? [{ ...rows[table] }] : [], error: null }) }),
        async single() {
          expect(predicates).toEqual({ id: "tenant", portfolio_id: "A" });
          return { data: { ...rows[table] }, error: null };
        },
      };
      return query;
    },
    update: (patch: Row) => {
      const predicates: Row = {};
      const query = {
        eq(key: string, value: string) { predicates[key] = value; return query; },
        async select() {
          mock.update(table, patch, predicates);
          const current = rows[table];
          if (!Object.entries(predicates).every(([key, value]) => current[key] === value)) {
            return { data: [], error: null };
          }
          rows[table] = { ...current, ...patch, updated_at: version(mock.update.mock.calls.length) };
          return { data: [rows[table]], error: null };
        },
      };
      return query;
    },
  }));
});

function Detail({ ticket }: { ticket: boolean }) {
  const { loading } = useAppData();
  if (loading) return null;
  return ticket ? <MaintenanceDetail /> : <TenantDetail />;
}

function show(ticket: boolean) {
  return render(<MemoryRouter initialEntries={[ticket ? "/ticket" : "/tenant"]}>
    <SettingsProvider><AppProvider><OverrideProvider>
      <Routes><Route path="/:id" element={<Detail ticket={ticket} />} /></Routes>
    </OverrideProvider></AppProvider></SettingsProvider>
  </MemoryRouter>);
}

async function edit(ticket: boolean, notes: string) {
  const buttons = await screen.findAllByRole("button", { name: "Edit" });
  fireEvent.click(buttons[buttons.length - 1]);
  const dialog = within(await screen.findByRole("dialog"));
  const field = dialog.getByLabelText(ticket ? "Internal Notes" : "Notes");
  fireEvent.change(field, { target: { value: notes } });
  return { field, save: () => fireEvent.click(dialog.getByRole("button", { name: "Save" })) };
}

describe("versioned detail editors", () => {
  it("preserves quick completion, discards cancelled drafts, and only patches notes on reopen", async () => {
    const view = show(true);
    const cancelled = await edit(true, "Discard");
    expect(cancelled.field).toHaveValue("Discard");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mark Completed" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark Completed" })).not.toBeInTheDocument());
    const today = localTodayISO();
    expect(mock.update).toHaveBeenCalledWith("maintenance_tickets", { status: "completed", completed_date: today },
      { id: "ticket", updated_at: initial });
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Completed")).toBeInTheDocument();
    const field = dialog.getByLabelText("Internal Notes");
    expect(field).toHaveValue("Initial");
    fireEvent.change(field, { target: { value: "New note" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("New note", { selector: "p" })).toBeInTheDocument();
    expect(mock.update).toHaveBeenLastCalledWith("maintenance_tickets", { internal_notes: "New note" },
      { id: "ticket", updated_at: version(1) });
    view.unmount();
    show(true);
    expect(await screen.findByText("New note")).toBeInTheDocument();
    expect(rows.maintenance_tickets).toMatchObject({ status: "completed", completed_date: today });
    expect(screen.queryByRole("button", { name: "Mark Completed" })).not.toBeInTheDocument();
  });

  it("uses the loaded tenant version, then the server's returned version", async () => {
    show(false);
    for (const [index, text] of ["First", "Second"].entries()) {
      (await edit(false, text)).save();
      expect(await screen.findByText(text, { selector: "p" })).toBeInTheDocument();
      expect(mock.update).toHaveBeenLastCalledWith("tenants", expect.objectContaining({ notes: text }),
        { id: "tenant", updated_at: index ? version(1) : initial });
    }
    expect(rows.tenants.updated_at).toBe(version(2));
  });

  it("preserves a stale maintenance draft without overwriting another writer", async () => {
    show(true);
    const { save, field } = await edit(true, "My draft");
    rows.maintenance_tickets = { ...rows.maintenance_tickets, internal_notes: "Another writer", updated_at: version(9) };
    save();
    await waitFor(() => expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({
      variant: "destructive", description: expect.stringContaining("Reload and retry"),
    })));
    expect(field).toHaveValue("My draft");
    expect(field).toBeEnabled();
    expect(rows.maintenance_tickets.internal_notes).toBe("Another writer");
  });

  it("lets the user compare a stale draft and retry only the notes against the refreshed version", async () => {
    show(false);
    const { save, field } = await edit(false, "My draft");
    rows.tenants = { ...rows.tenants, first_name: "Changed", notes: "Another writer", updated_at: version(9) };
    save();
    const dialog = within(screen.getByRole("dialog"));
    const alert = await dialog.findByRole("alert");
    expect(alert).toHaveTextContent("This tenant changed while you were editing");
    expect(field).toHaveAccessibleDescription(alert.textContent!);
    expect(mock.toast).not.toHaveBeenCalled();
    expect(field).toHaveValue("My draft");
    expect(dialog.queryByRole("button", { name: "Save" })).toBeNull();
    expect(rows.tenants.notes).toBe("Another writer");
    fireEvent.click(dialog.getByRole("button", { name: "Reload saved notes" }));
    expect(await dialog.findByText("Another writer")).toBeInTheDocument();
    expect(dialog.getByLabelText("Your draft")).toHaveValue("My draft");
    expect(mock.update).toHaveBeenCalledTimes(1);
    fireEvent.change(field, { target: { value: "Merged notes" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save my version" }));
    expect(await screen.findByText("Merged notes", { selector: "p" })).toBeInTheDocument();
    expect(mock.update).toHaveBeenLastCalledWith("tenants", { notes: "Merged notes" },
      { id: "tenant", updated_at: version(9) });
    expect(rows.tenants.first_name).toBe("Changed");
  });

  it("keeps a draft when the saved notes cannot be reloaded and cancels without another write", async () => {
    show(false);
    const { save, field } = await edit(false, "Unsaved notes");
    rows.tenants = { ...rows.tenants, notes: "Someone else's notes", updated_at: version(9) };
    save();
    const dialog = within(screen.getByRole("dialog"));
    const reload = await dialog.findByRole("button", { name: "Reload saved notes" });
    mock.from.mockImplementationOnce(() => { throw new Error("Connection failed"); });
    fireEvent.click(reload);
    expect(await dialog.findByText(/Could not reload the saved notes/)).toBeInTheDocument();
    expect(field).toHaveValue("Unsaved notes");
    fireEvent.click(reload);
    expect(await dialog.findByText("Someone else's notes")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Someone else's notes")).toBeInTheDocument();
    expect(mock.update).toHaveBeenCalledTimes(1);
  });
});
