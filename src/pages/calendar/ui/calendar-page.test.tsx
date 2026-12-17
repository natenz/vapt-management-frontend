import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamCalendar } from "@/entities/calendar";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  Element.prototype.scrollIntoView ??= () => {};
});

type Row = { id: string };
// SVAR butuh ukuran nyata; di jsdom cukup render sel tiap baris.
vi.mock("@svar-ui/react-gantt", () => ({
  Gantt: ({ tasks, columns }: { tasks: Row[]; columns: { id: string; cell?: ComponentType<{ row: Row }> }[] }) => (
    <div data-testid="calendar-gantt">
      {tasks.map((t) => (
        <div key={t.id} data-row={t.id}>
          {columns.map((c) => (c.cell ? <c.cell key={c.id} row={t} /> : null))}
        </div>
      ))}
    </div>
  ),
  Willow: ({ children }: { children: ReactNode }) => <>{children}</>,
  locateTask: () => null,
}));
vi.mock("@svar-ui/react-gantt/all.css", () => ({}));

const api = vi.hoisted(() => ({
  getCalendar: vi.fn(),
  listHolidays: vi.fn(),
  createHoliday: vi.fn(),
  deleteHoliday: vi.fn(),
}));
vi.mock("@/entities/calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/calendar")>()),
  ...api,
}));

const booking = (mandays_id: number, project_id: number, project_name: string) => ({
  mandays_id, project_id, project_name, project_code: `P${project_id}`, asset_name: "Portal",
  start_date: "2026-12-07", end_date: "2026-12-11", allocated_mandays: 5, masked: false, warnings: [],
});
const calendar: TeamCalendar = {
  from: "2026-12-01",
  to: "2026-12-31",
  holidays: [],
  people: [
    { sys_user_id: 5, name: "Budi Santoso", workdays: 22, bookings: [booking(1, 3, "VAPT HRIS")] },
    { sys_user_id: 6, name: "Citra Lestari", workdays: 22, bookings: [booking(2, 4, "VAPT Billing")] },
  ],
};

async function mount(role: string, path = "/calendar", withoutRead: string[] = []) {
  const user = sessionUserFor(role as BuiltInRole, 2);
  useSession.setState({
    token: "t",
    user: { ...user, permissions: user.permissions!.map((p) => (withoutRead.includes(p.menu_key) ? { ...p, can_read: false } : p)) },
  });
  const { CalendarPage } = await import("./calendar-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <CalendarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rows = () => [...document.querySelectorAll("[data-row]")].map((r) => r.getAttribute("data-row"));

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 9)); // Rabu, 2 Des 2026
    for (const fn of Object.values(api)) fn.mockReset();
    api.getCalendar.mockResolvedValue(calendar);
    api.listHolidays.mockResolvedValue([{ holiday_id: 1, date: "2026-12-25", name: "Libur kantor" }]);
    api.createHoliday.mockResolvedValue({ holiday_id: 2, date: "2026-12-31", name: "Tutup buku", conflicts: [] });
  });
  afterEach(() => vi.useRealTimers());

  it("tombol hapus libur mengikuti hak delete, bukan create", async () => {
    await mount("tech_lead", "/calendar?tab=libur");
    useSession.setState({ user: withoutRights(useSession.getState().user!, "holidays", "can_delete") });
    expect(await screen.findByText("Libur kantor")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add holiday" })).toBeInTheDocument();
  });

  it("tanpa hak read Holidays tidak ada tab hari libur, lewat alamat pun", async () => {
    await mount("tech_lead", "/calendar?tab=libur", ["holidays"]);
    expect(await screen.findByTestId("calendar-gantt")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Holidays" })).not.toBeInTheDocument();
    expect(api.listHolidays).not.toHaveBeenCalled();
  });

  it("memuat jadwal bulan berjalan sebagai Gantt harian, tanpa bagian cuti", async () => {
    await mount("tech_lead");
    await waitFor(() => expect(api.getCalendar).toHaveBeenCalledWith({ from: "2026-12-01", to: "2026-12-31" }));
    expect(await screen.findByTestId("calendar-gantt")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Snapshot interval" })).toHaveTextContent("Day");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Calendar", "Holidays"]);
    expect(screen.queryByText(/\bleave\b/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/conflict/i)).not.toBeInTheDocument();
  });

  it("berpindah ke bulan berikutnya memuat rentang bulan itu", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");
    await user.click(screen.getByRole("button", { name: "Next range" }));
    await waitFor(() => expect(api.getCalendar).toHaveBeenCalledWith({ from: "2027-01-01", to: "2027-01-31" }));
  });

  it("tombol Hari ini kembali ke bulan berjalan", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");
    await user.click(screen.getByRole("button", { name: "Next range" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Data range: 1 Jan/ })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("button", { name: /Data range: 1 Dec/ })).toBeInTheDocument();
  });

  it("menyaring menurut pentester dan proyek", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:5", "user:6"]);

    await user.selectOptions(screen.getByLabelText("Filter by pentester"), "6");
    expect(rows()).toEqual(["user:6"]);

    await user.selectOptions(screen.getByLabelText("Filter by pentester"), "");
    await user.selectOptions(screen.getByLabelText("Filter by project"), "3");
    expect(rows()).toEqual(["user:5"]);
  });

  it("pentester tidak punya filter pentester", async () => {
    await mount("pentester");
    await screen.findByTestId("calendar-gantt");
    expect(screen.queryByLabelText("Filter by pentester")).not.toBeInTheDocument();
  });

  it("menjelaskan kegagalan memuat", async () => {
    api.getCalendar.mockRejectedValue(new Error("The calendar range can be at most 366 days."));
    await mount("tech_lead");
    expect(await screen.findByText("The calendar range can be at most 366 days.")).toBeInTheDocument();
  });

  it("tech lead mengelola hari libur", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?tab=libur");
    await waitFor(() => expect(api.listHolidays).toHaveBeenCalledWith(2026));
    expect(await screen.findByText("Libur kantor")).toBeInTheDocument();
    // Form-nya tidak lagi menempel di halaman: baru ada sesudah tombolnya ditekan.
    expect(screen.queryByLabelText("Holiday date")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add holiday" }));
    const form = await screen.findByRole("dialog", { name: "Add holiday" });
    await user.type(within(form).getByLabelText("Holiday date"), "2026-12-31");
    await user.type(within(form).getByLabelText("Holiday name"), "Tutup buku");
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    await waitFor(() => expect(api.createHoliday).toHaveBeenCalledWith({ date: "2026-12-31", name: "Tutup buku" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("popup tambah libur menolak isian kosong, dan isian lama hilang sesudah ditutup", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?tab=libur");
    await user.click(await screen.findByRole("button", { name: "Add holiday" }));
    const form = await screen.findByRole("dialog", { name: "Add holiday" });
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    expect(within(form).getByText("Enter the holiday date and name")).toBeInTheDocument();
    await user.type(within(form).getByLabelText("Holiday name"), "Setengah jadi");
    await user.click(within(form).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Add holiday" }));
    expect(await screen.findByLabelText("Holiday name")).toHaveValue("");
    expect(screen.queryByText("Enter the holiday date and name")).not.toBeInTheDocument();
    expect(api.createHoliday).not.toHaveBeenCalled();
  });

  it("hapus libur minta konfirmasi dulu", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?tab=libur");
    await user.click(await screen.findByRole("button", { name: "Remove Libur kantor" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove holiday?" });
    expect(confirm).toHaveTextContent("Libur kantor");
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(api.deleteHoliday).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Remove Libur kantor" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.deleteHoliday).toHaveBeenCalledWith(1));
  });

  it("gagal menghapus libur dijelaskan di popup yang tetap terbuka", async () => {
    const user = userEvent.setup();
    api.deleteHoliday.mockRejectedValue(new Error("Holiday is locked."));
    await mount("tech_lead", "/calendar?tab=libur");
    await user.click(await screen.findByRole("button", { name: "Remove Libur kantor" }));
    const confirm = await screen.findByRole("dialog");
    await user.click(within(confirm).getByRole("button", { name: "Remove" }));
    expect(await within(confirm).findByText("Holiday is locked.")).toBeInTheDocument();
  });

  it("PM hanya melihat hari libur", async () => {
    await mount("project_manager", "/calendar?tab=libur");
    expect(await screen.findByText("Libur kantor")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add holiday" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
  });
});
