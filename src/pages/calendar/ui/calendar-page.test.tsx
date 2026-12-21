import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamCalendar } from "@/entities/calendar";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { ApiError } from "@/shared/api";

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
  listLeaves: vi.fn(),
  createLeave: vi.fn(),
  deleteLeave: vi.fn(),
}));
const users = vi.hoisted(() => ({ listUsers: vi.fn() }));
vi.mock("@/entities/user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/user")>()),
  ...users,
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
    // Citra: dua proyek dan 7 hari kerja; Budi: satu proyek dan 5 hari kerja; Dimas kosong.
    {
      sys_user_id: 6, name: "Citra Lestari", workdays: 22,
      bookings: [booking(2, 4, "VAPT Billing"), { ...booking(3, 5, "VAPT Mobile"), start_date: "2026-12-14", end_date: "2026-12-15" }],
    },
    { sys_user_id: 7, name: "Dimas Prakoso", workdays: 22, bookings: [] },
  ],
};

function Where() {
  return <output data-testid="where">{useLocation().search}</output>;
}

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
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const where = () => screen.getByTestId("where");
const rows = () => [...document.querySelectorAll("[data-row]")].map((r) => r.getAttribute("data-row"));

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 9)); // Rabu, 2 Des 2026
    for (const fn of Object.values(api)) fn.mockReset();
    api.getCalendar.mockResolvedValue(calendar);
    api.listHolidays.mockResolvedValue([{ holiday_id: 1, date: "2026-12-25", name: "Libur kantor" }]);
    api.createHoliday.mockResolvedValue({ holiday_id: 2, date: "2026-12-31", name: "Tutup buku", conflicts: [] });
    users.listUsers.mockReset();
    users.listUsers.mockResolvedValue([
      { sys_user_id: 5, username: "budi", email: "b@x.test", role_id: 4, role: { role_id: 4, role_name: "pentester" }, profile: { user_id: 5, full_name: "Budi Santoso", department: "" } },
      { sys_user_id: 6, username: "citra", email: "c@x.test", role_id: 4, role: { role_id: 4, role_name: "pentester" }, profile: { user_id: 6, full_name: "Citra Lestari", department: "" } },
      { sys_user_id: 9, username: "lead", email: "l@x.test", role_id: 2, role: { role_id: 2, role_name: "tech_lead" }, profile: { user_id: 9, full_name: "Tech Lead", department: "" } },
    ]);
    api.listLeaves.mockResolvedValue([
      { leave_id: 1, sys_user_id: 2, name: "Me Myself", start_date: "2026-12-07", end_date: "2026-12-09", workdays: 3, reason: "Family" },
      { leave_id: 2, sys_user_id: 6, name: "Citra Lestari", start_date: "2026-12-14", end_date: "2026-12-14", workdays: 1, reason: "" },
    ]);
    api.createLeave.mockResolvedValue({ leave_id: 3, sys_user_id: 6, name: "Citra Lestari", start_date: "2026-12-21", end_date: "2026-12-22", workdays: 2, reason: "Annual leave", conflicts: [] });
    api.deleteLeave.mockResolvedValue(null);
  });
  afterEach(() => vi.useRealTimers());

  it("tombol hapus libur mengikuti hak delete, bukan create", async () => {
    await mount("tech_lead", "/calendar?tab=libur");
    useSession.setState({ user: withoutRights(useSession.getState().user!, "holidays", "can_delete") });
    expect(await screen.findByText("Libur kantor")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove Libur kantor" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add holiday" })).toBeInTheDocument();
  });

  it("tanpa hak read Holidays tidak ada tab hari libur, lewat alamat pun", async () => {
    await mount("tech_lead", "/calendar?tab=libur", ["holidays", "leaves"]);
    expect(await screen.findByTestId("calendar-gantt")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Holidays" })).not.toBeInTheDocument();
    expect(api.listHolidays).not.toHaveBeenCalled();
    expect(api.listLeaves).not.toHaveBeenCalled();
  });

  it("tanpa hak Holidays tab itu tetap ada untuk cuti, tanpa daftar hari libur", async () => {
    await mount("tech_lead", "/calendar?tab=libur", ["holidays"]);
    expect(await screen.findByRole("region", { name: "Leave" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Holidays" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Company holidays" })).not.toBeInTheDocument();
    expect(api.listHolidays).not.toHaveBeenCalled();
  });

  it("Tech Lead mencatat cuti untuk orang lain dan bisa menghapus cuti siapa saja", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?tab=libur");
    await waitFor(() => expect(api.listLeaves).toHaveBeenCalledWith({ from: "2026-01-01", to: "2026-12-31" }));
    expect(await screen.findByRole("table", { name: "Leave 2026" })).toHaveTextContent("Citra Lestari");
    expect(screen.getAllByRole("button", { name: /^Remove leave of/ })).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Add leave" }));
    const form = await screen.findByRole("dialog", { name: "Add leave" });
    // Hanya orang yang bekerja di proyek yang bisa dipilih, bukan Tech Lead.
    expect(within(form).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a person", "Budi Santoso", "Citra Lestari"]);
    await user.selectOptions(within(form).getByLabelText("Resource"), "6");
    await user.type(within(form).getByLabelText("From"), "2026-12-21");
    await user.type(within(form).getByLabelText("To"), "2026-12-22");
    await user.type(within(form).getByLabelText("Reason (optional)"), "Annual leave");
    await user.click(within(form).getByRole("button", { name: "Add leave" }));
    await waitFor(() =>
      expect(api.createLeave).toHaveBeenCalledWith({ sys_user_id: 6, start_date: "2026-12-21", end_date: "2026-12-22", reason: "Annual leave" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /^Remove leave of Citra Lestari/ }));
    await user.click(within(await screen.findByRole("dialog", { name: "Remove leave?" })).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.deleteLeave).toHaveBeenCalledWith(2));
  });

  it("pentester mencatat cutinya sendiri tanpa memilih orang, dan hanya bisa menghapus miliknya", async () => {
    const user = userEvent.setup();
    await mount("pentester", "/calendar?tab=libur");
    expect(await screen.findByRole("table", { name: "Leave 2026" })).toBeInTheDocument();
    // Cuti nomor 1 milik sesi ini (id 2), nomor 2 milik orang lain.
    expect(screen.getAllByRole("button", { name: /^Remove leave of/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Remove leave of Me Myself/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add holiday" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add leave" }));
    const form = await screen.findByRole("dialog", { name: "Add leave" });
    expect(within(form).queryByLabelText("Resource")).not.toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Add leave" }));
    expect(within(form).getByText("Enter the first and last day of the leave")).toBeInTheDocument();
    await user.type(within(form).getByLabelText("From"), "2026-12-22");
    await user.type(within(form).getByLabelText("To"), "2026-12-21");
    await user.click(within(form).getByRole("button", { name: "Add leave" }));
    expect(within(form).getByText("The last day must be on or after the first day")).toBeInTheDocument();
    expect(api.createLeave).not.toHaveBeenCalled();

    await user.clear(within(form).getByLabelText("To"));
    await user.type(within(form).getByLabelText("To"), "2026-12-22");
    await user.click(within(form).getByRole("button", { name: "Add leave" }));
    await waitFor(() => expect(api.createLeave).toHaveBeenCalledWith({ start_date: "2026-12-22", end_date: "2026-12-22", reason: "" }));
  });

  it("tanpa hak membuat cuti tidak ada tombol Add leave", async () => {
    await mount("tech_lead", "/calendar?tab=libur");
    await screen.findByRole("table", { name: "Leave 2026" });
    useSession.setState({ user: withoutRights(useSession.getState().user!, "leaves", "can_create") });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Add leave" })).not.toBeInTheDocument());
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

  it("filter pentester berupa centang, beberapa sekaligus, dan tersimpan di alamat", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:5", "user:6", "user:7"]);

    await user.click(screen.getByRole("button", { name: "Filter Pentester" }));
    await user.click(await screen.findByRole("checkbox", { name: /Citra Lestari/ }));
    expect(rows()).toEqual(["user:6"]);
    expect(where()).toHaveTextContent("orang=6");

    await user.click(screen.getByRole("checkbox", { name: /Dimas Prakoso/ }));
    expect(rows()).toEqual(["user:6", "user:7"]);
    expect(where()).toHaveTextContent("orang=6%2C7");
    expect(screen.getByRole("button", { name: "Filter Pentester: Citra Lestari, Dimas Prakoso" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(rows()).toEqual(["user:5", "user:6", "user:7"]);
    expect(where()).not.toHaveTextContent("orang");
  });

  it("filter proyek juga centang: yang tidak mengerjakan proyek terpilih hilang", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");

    await user.click(screen.getByRole("button", { name: "Filter Project" }));
    expect((await screen.findAllByRole("checkbox")).map((c) => c.closest("label")?.textContent)).toEqual([
      "VAPT Billing1", "VAPT HRIS1", "VAPT Mobile1",
    ]);
    await user.click(screen.getByRole("checkbox", { name: /VAPT HRIS/ }));
    expect(rows()).toEqual(["user:5"]);
    expect(where()).toHaveTextContent("proyek=3");

    await user.click(screen.getByRole("checkbox", { name: /VAPT Billing/ }));
    expect(rows()).toEqual(["user:5", "user:6"]);
    expect(where()).toHaveTextContent("proyek=4%2C3");
  });

  it("pentester dan proyek bisa dipakai bersamaan", async () => {
    await mount("tech_lead", "/calendar?orang=5%2C6&proyek=3");
    expect(await screen.findByTestId("calendar-gantt")).toBeInTheDocument();
    expect(rows()).toEqual(["user:5"]);
  });

  it("alamat lama dengan satu id tetap berlaku", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?orang=6");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:6"]);
    await user.click(screen.getByRole("button", { name: /^Filter Pentester/ }));
    expect(await screen.findByRole("checkbox", { name: /Citra Lestari/ })).toBeChecked();
  });

  it("pilihan pentester menunjukkan jumlah proyeknya dan bisa dicari", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");
    await user.click(screen.getByRole("button", { name: "Filter Pentester" }));
    expect((await screen.findAllByRole("checkbox")).map((c) => c.closest("label")?.textContent)).toEqual([
      "Budi Santoso1", "Citra Lestari2", "Dimas Prakoso0",
    ]);
    await user.type(screen.getByRole("searchbox", { name: "Search Pentester" }), "cit");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("tombol Reset filters muncul bila ada filter dan mengosongkan semuanya", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?orang=6&proyek=4");
    await screen.findByTestId("calendar-gantt");
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(rows()).toEqual(["user:5", "user:6", "user:7"]);
    expect(where()).not.toHaveTextContent(/orang|proyek/);
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });

  it("urutan bawaan menurut nama, dan Sort mengubahnya serta tersimpan di alamat", async () => {
    const user = userEvent.setup();
    await mount("tech_lead");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:5", "user:6", "user:7"]);

    await user.click(screen.getByRole("button", { name: "Sort: Name (A–Z)" }));
    expect(screen.getAllByRole("menuitemcheckbox").map((i) => i.textContent)).toEqual([
      "Name (A–Z)", "Most projects", "Busiest first", "Most available first",
    ]);
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Busiest first" }));
    expect(rows()).toEqual(["user:6", "user:5", "user:7"]);
    expect(where()).toHaveTextContent("urutan=busy");
    expect(screen.getByRole("button", { name: "Sort: Busiest first" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Sort/ }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Most available first" }));
    expect(rows()).toEqual(["user:7", "user:5", "user:6"]);

    await user.click(screen.getByRole("button", { name: /^Sort/ }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Name (A–Z)" }));
    expect(rows()).toEqual(["user:5", "user:6", "user:7"]);
    expect(where()).not.toHaveTextContent("urutan");
  });

  it("alamat dengan urutan dipakai, dan urutan yang tidak dikenal diabaikan", async () => {
    await mount("tech_lead", "/calendar?urutan=projects");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:6", "user:5", "user:7"]);
  });

  it("urutan yang tidak dikenal kembali ke nama", async () => {
    await mount("tech_lead", "/calendar?urutan=asal");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:5", "user:6", "user:7"]);
    expect(screen.getByRole("button", { name: "Sort: Name (A–Z)" })).toBeInTheDocument();
  });

  it("filter proyek ikut menentukan urutan Sort", async () => {
    // Hanya proyek Mobile (14–15 Des, 2 hari): Citra saja; urutan tidak mengubah isinya.
    await mount("tech_lead", "/calendar?proyek=5&urutan=busy");
    await screen.findByTestId("calendar-gantt");
    expect(rows()).toEqual(["user:6"]);
  });

  it("pentester tidak punya filter pentester dan tidak perlu Sort, tetapi masih bisa menyaring proyek", async () => {
    await mount("pentester");
    await screen.findByTestId("calendar-gantt");
    expect(screen.queryByRole("button", { name: /^Filter Pentester/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Sort/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Filter Project/ })).toBeInTheDocument();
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
    expect(screen.queryByLabelText("Holiday name")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add holiday" }));
    const form = await screen.findByRole("dialog", { name: "Add holiday" });
    await user.type(within(form).getByLabelText("From"), "2026-12-31");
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

  it("libur beberapa hari disimpan per hari kerja, yang sudah tercatat dilewati", async () => {
    const user = userEvent.setup();
    api.createHoliday.mockImplementation(async ({ date, name }: { date: string; name: string }) => {
      if (date === "2026-12-25") throw new ApiError("This date is already recorded as a holiday.", 409);
      return { holiday_id: Number(date.slice(8)), date, name, conflicts: [] };
    });
    await mount("tech_lead", "/calendar?tab=libur");
    await user.click(await screen.findByRole("button", { name: "Add holiday" }));
    const form = await screen.findByRole("dialog", { name: "Add holiday" });
    await user.type(within(form).getByLabelText("From"), "2026-12-24");
    await user.type(within(form).getByLabelText("To (optional)"), "2026-12-29");
    await user.type(within(form).getByLabelText("Holiday name"), "Cuti bersama");
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // 26 dan 27 akhir pekan, jadi tidak dikirim.
    expect(api.createHoliday.mock.calls.map(([body]) => body.date)).toEqual(["2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29"]);
  });

  it("rentang libur yang terbalik atau terlalu panjang ditolak sebelum dikirim", async () => {
    const user = userEvent.setup();
    await mount("tech_lead", "/calendar?tab=libur");
    await user.click(await screen.findByRole("button", { name: "Add holiday" }));
    const form = await screen.findByRole("dialog", { name: "Add holiday" });
    await user.type(within(form).getByLabelText("From"), "2026-12-29");
    await user.type(within(form).getByLabelText("To (optional)"), "2026-12-24");
    await user.type(within(form).getByLabelText("Holiday name"), "Terbalik");
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    expect(within(form).getByText("The last day must be on or after the first day")).toBeInTheDocument();
    await user.clear(within(form).getByLabelText("To (optional)"));
    await user.type(within(form).getByLabelText("To (optional)"), "2027-12-24");
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    expect(within(form).getByText("A holiday range can be at most 31 days")).toBeInTheDocument();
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
    expect(screen.queryByRole("button", { name: "Remove Libur kantor" })).not.toBeInTheDocument();
  });
});
