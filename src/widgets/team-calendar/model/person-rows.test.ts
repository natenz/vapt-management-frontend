import { describe, expect, it } from "vitest";
import type { CalendarBooking, TeamCalendar } from "@/entities/calendar";
import { buildPersonRows, type CalendarEntry } from "./person-rows";

const range = { start: new Date(2026, 11, 1), end: new Date(2026, 11, 31) };

const booking = (over: Partial<CalendarBooking> = {}): CalendarBooking => ({
  mandays_id: 1, project_id: 3, project_name: "VAPT HRIS", project_code: "PRJ-3", asset_name: "Portal",
  start_date: "2026-12-04", end_date: "2026-12-10", allocated_mandays: 4, masked: false, warnings: [], ...over,
});
const billing = (over: Partial<CalendarBooking> = {}) =>
  booking({ project_id: 4, project_name: "VAPT Billing", asset_name: "Web", ...over });
const person = (sys_user_id: number, name: string, bookings: CalendarBooking[]) => ({ sys_user_id, name, workdays: 22, bookings });

/** Budi dipesan HRIS (4–10) dan Billing (8–11) sekaligus; Citra di Billing 14–15; Dimas kosong. */
const data: TeamCalendar = {
  from: "2026-12-01",
  to: "2026-12-31",
  holidays: [{ holiday_id: 1, date: "2026-12-09", name: "Libur kantor" }],
  people: [
    person(5, "Budi Santoso", [
      booking({ warnings: ["other_project"] }),
      billing({ mandays_id: 2, asset_name: "API", start_date: "2026-12-08", end_date: "2026-12-11", warnings: ["other_project"] }),
    ]),
    person(6, "Citra", [billing({ mandays_id: 3, start_date: "2026-12-14", end_date: "2026-12-15", allocated_mandays: 2 })]),
    person(7, "Dimas", []),
  ],
};

const days = (entry: CalendarEntry) => entry.segments.map((s) => `${s.startsAt.slice(8)}-${s.endsAt.slice(8)}`);
const build = (calendar: TeamCalendar = data, options: Partial<Parameters<typeof buildPersonRows>[2]> = {}) =>
  buildPersonRows(calendar, range, { splitDays: true, ...options });
const only = (bookings: CalendarBooking[], holidays: TeamCalendar["holidays"] = []) =>
  build({ ...data, holidays, people: [person(6, "Citra", bookings)] })[0]!;
const none = { personIds: [], projectIds: [] };

describe("buildPersonRows", () => {
  it("membuat satu baris per pentester, termasuk yang kosong", () => {
    expect(build().map((r) => [r.id, r.personId, r.name])).toEqual([
      ["user:5", 5, "Budi Santoso"],
      ["user:6", 6, "Citra"],
      ["user:7", 7, "Dimas"],
    ]);
    expect(build()[2]).toMatchObject({ periods: "", entries: [], projectCount: 0, bookedDays: 0 });
  });

  it("tiap penugasan punya batang sendiri yang memuat proyeknya, supaya bisa diwarnai menurut proyek", () => {
    const [budi] = build();
    expect(budi!.entries.map((e) => [e.projectId, e.projectName, days(e)])).toEqual([
      [3, "VAPT HRIS", ["04-04", "07-08", "10-10"]],
      [4, "VAPT Billing", ["08-08", "10-11"]],
    ]);
    expect(budi).not.toHaveProperty("color");
    expect(budi).not.toHaveProperty("segments");
  });

  it("batang putus di akhir pekan dan libur, dengan posisi dalam persen rentang tampilan", () => {
    const [budi, citra] = build();
    expect(days(citra!.entries[0]!)).toEqual(["14-15"]);
    expect(budi!.entries[0]!.segments[0]).toMatchObject({ left: (3 / 31) * 100, width: (1 / 31) * 100 });
  });

  it("meringkas dari tanggal berapa sampai berapa dia bekerja", () => {
    const [budi, citra] = build();
    expect(budi!.periods).toBe("4–11 Dec");
    expect(citra!.periods).toBe("14–15 Dec");
  });

  it("periode yang hanya dipisah akhir pekan atau libur digabung, yang berjeda hari kerja dipisah", () => {
    const row = only(
      [
        billing({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-04" }),
        billing({ mandays_id: 2, start_date: "2026-12-08", end_date: "2026-12-08" }),
        billing({ mandays_id: 3, start_date: "2026-12-14", end_date: "2026-12-15" }),
      ],
      [{ holiday_id: 1, date: "2026-12-07", name: "Libur" }],
    );
    expect(row.periods).toBe("1–8 Dec, 14–15 Dec");
  });

  it("menyebut tanggal asli meski penugasannya melewati rentang tampilan", () => {
    const row = only([billing({ start_date: "2026-11-25", end_date: "2026-12-02" })]);
    expect(row.periods).toBe("25 Nov – 2 Dec");
    expect(days(row.entries[0]!)).toEqual(["01-02"]);
    expect(only([billing({ start_date: "2026-12-03", end_date: "2026-12-03" })]).periods).toBe("3 Dec");
  });

  it("mencatat proyek tiap orang", () => {
    const [budi] = build();
    expect(budi!.entries).toMatchObject([
      {
        mandaysId: 1, projectId: 3, projectName: "VAPT HRIS", asset: "Portal", startDate: "2026-12-04",
        endDate: "2026-12-10", allocatedMandays: 4,
      },
      {
        mandaysId: 2, projectId: 4, projectName: "VAPT Billing", asset: "API", startDate: "2026-12-08",
        endDate: "2026-12-11", allocatedMandays: 4,
      },
    ]);
  });

  it("menyamarkan proyek PM lain, tanpa id proyek", () => {
    const hidden = { masked: true, project_id: 0, project_name: "", project_code: "", asset_name: "" };
    const row = only([
      booking({ ...hidden, mandays_id: 9, start_date: "2026-12-14", end_date: "2026-12-14" }),
      billing({ mandays_id: 3, start_date: "2026-12-14", end_date: "2026-12-15" }),
    ]);
    expect(row.entries.map((e) => [e.projectName, e.projectId])).toEqual([
      ["Another project", undefined],
      ["VAPT Billing", 4],
    ]);
  });

  it("peringatan jadwal dari BE tidak mengubah tampilan kalender", () => {
    const row = only([
      billing({ start_date: "2026-12-14", end_date: "2026-12-15", warnings: ["other_project", "exceeds_workdays"] }),
    ]);
    expect(days(row.entries[0]!)).toEqual(["14-15"]);
    expect(row.entries[0]).not.toHaveProperty("warning");
    expect(row.entries[0]!.segments[0]).not.toHaveProperty("conflict");
  });

  it("pada skala minggu dan bulan batang tidak diputus di hari nonkerja", () => {
    expect(days(build(data, { splitDays: false })[0]!.entries[0]!)).toEqual(["04-10"]);
  });

  it("penugasan di luar rentang diabaikan, yang seluruhnya di hari nonkerja tetap digambar", () => {
    expect(only([billing({ start_date: "2027-01-04", end_date: "2027-01-08" })])).toMatchObject({ entries: [], periods: "" });
    expect(days(only([billing({ start_date: "2026-12-05", end_date: "2026-12-06" })]).entries[0]!)).toEqual(["05-06"]);
  });

  it("kosong bila data belum ada", () => {
    expect(buildPersonRows(undefined, range, { splitDays: true })).toEqual([]);
  });
});

describe("jalur batang", () => {
  it("penugasan yang tanggalnya bertumpang tindih dibagi dua jalur, yang tidak bertumpang satu jalur", () => {
    const [budi, citra] = build();
    expect(budi!.entries.map((e) => [e.projectName, e.lane, e.lanes])).toEqual([
      ["VAPT HRIS", 0, 2],
      ["VAPT Billing", 1, 2],
    ]);
    expect(citra!.entries.map((e) => [e.lane, e.lanes])).toEqual([[0, 1]]);

    const apart = only([
      billing({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-02" }),
      billing({ mandays_id: 2, start_date: "2026-12-03", end_date: "2026-12-04" }),
    ]);
    expect(apart.entries.map((e) => [e.lane, e.lanes])).toEqual([[0, 1], [0, 1]]);
  });

  it("jalur dipakai ulang sesudah penugasan di jalur itu selesai", () => {
    const row = only([
      billing({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-10" }),
      billing({ mandays_id: 2, start_date: "2026-12-02", end_date: "2026-12-03" }),
      billing({ mandays_id: 3, start_date: "2026-12-04", end_date: "2026-12-05" }),
    ]);
    expect(row.entries.map((e) => [e.mandaysId, e.lane, e.lanes])).toEqual([[1, 0, 2], [2, 1, 2], [3, 1, 2]]);
  });
});

describe("hitungan per orang", () => {
  it("menghitung proyek yang berbeda, bukan penugasannya", () => {
    const row = only([
      billing({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-02" }),
      billing({ mandays_id: 2, start_date: "2026-12-14", end_date: "2026-12-15" }),
      booking({ mandays_id: 3, start_date: "2026-12-16", end_date: "2026-12-16" }),
    ]);
    expect(row.entries).toHaveLength(3);
    expect(row.projectCount).toBe(2);
  });

  it("tiap penugasan proyek PM lain dihitung sendiri karena identitasnya tidak diketahui", () => {
    const hidden = { masked: true, project_id: 0, project_name: "", project_code: "", asset_name: "" };
    const row = only([
      booking({ ...hidden, mandays_id: 8, start_date: "2026-12-01", end_date: "2026-12-01" }),
      booking({ ...hidden, mandays_id: 9, start_date: "2026-12-14", end_date: "2026-12-14" }),
    ]);
    expect(row.projectCount).toBe(2);
  });

  it("hari terisi hanya hari kerja, tanpa akhir pekan dan libur, dan tidak dobel bila bertumpang", () => {
    const [budi, citra, dimas] = build();
    // 4, 7, 8, 10, 11 Des (5 dan 6 akhir pekan, 9 libur); 8, 10, 11 dipesan dua proyek tapi dihitung sekali.
    expect(budi!.bookedDays).toBe(5);
    expect(citra!.bookedDays).toBe(2);
    expect(dimas!.bookedDays).toBe(0);
  });

  it("hanya menghitung hari di dalam rentang tampilan", () => {
    expect(only([billing({ start_date: "2026-11-25", end_date: "2026-12-02" })]).bookedDays).toBe(2);
  });
});

describe("filter", () => {
  it("tanpa pilihan, semua orang tampil", () => {
    expect(build(data, { filters: none }).map((r) => r.id)).toEqual(["user:5", "user:6", "user:7"]);
  });

  it("beberapa pentester sekaligus", () => {
    expect(build(data, { filters: { personIds: [6], projectIds: [] } }).map((r) => r.id)).toEqual(["user:6"]);
    expect(build(data, { filters: { personIds: [5, 7], projectIds: [] } }).map((r) => r.id)).toEqual(["user:5", "user:7"]);
  });

  it("beberapa proyek sekaligus, yang tidak punya penugasan itu hilang", () => {
    const hrisOnly = build(data, { filters: { personIds: [], projectIds: [3] } });
    expect(hrisOnly.map((r) => r.id)).toEqual(["user:5"]);
    expect(hrisOnly[0]!.entries.map((e) => e.projectName)).toEqual(["VAPT HRIS"]);
    expect(days(hrisOnly[0]!.entries[0]!)).toEqual(["04-04", "07-08", "10-10"]);

    const both = build(data, { filters: { personIds: [], projectIds: [3, 4] } });
    expect(both.map((r) => r.id)).toEqual(["user:5", "user:6"]);
    expect(both[0]!.entries).toHaveLength(2);
  });

  it("pentester dan proyek bisa dipakai bersamaan", () => {
    expect(build(data, { filters: { personIds: [5, 6], projectIds: [4] } }).map((r) => r.id)).toEqual(["user:5", "user:6"]);
    expect(build(data, { filters: { personIds: [6], projectIds: [3] } })).toEqual([]);
  });

  it("filter proyek mengubah jumlah proyek, hari terisi, dan jalur", () => {
    const [budi] = build(data, { filters: { personIds: [], projectIds: [3] } });
    expect(budi).toMatchObject({ projectCount: 1, bookedDays: 4 });
    expect(budi!.entries.map((e) => [e.lane, e.lanes])).toEqual([[0, 1]]);
  });

  it("proyek PM lain yang disamarkan tidak cocok dengan filter proyek mana pun", () => {
    const hidden = { masked: true, project_id: 0, project_name: "", project_code: "", asset_name: "" };
    const row = build(
      { ...data, people: [person(6, "Citra", [booking({ ...hidden, mandays_id: 9 })])] },
      { filters: { personIds: [], projectIds: [3, 0] } },
    );
    expect(row).toEqual([]);
  });
});

describe("urutan", () => {
  const sorted: TeamCalendar = {
    ...data,
    holidays: [],
    people: [
      // Zed: satu proyek, banyak hari. Amir: dua proyek, sedikit hari. Bayu: kosong.
      person(1, "Zed", [booking({ start_date: "2026-12-01", end_date: "2026-12-11" })]),
      person(2, "Amir", [
        booking({ mandays_id: 2, start_date: "2026-12-01", end_date: "2026-12-01" }),
        billing({ mandays_id: 3, start_date: "2026-12-02", end_date: "2026-12-02" }),
      ]),
      person(3, "Bayu", []),
    ],
  };
  const names = (sort: NonNullable<Parameters<typeof buildPersonRows>[2]["sort"]>) =>
    build(sorted, { sort }).map((r) => r.name);

  it("bawaannya menurut nama", () => {
    expect(build(sorted).map((r) => r.name)).toEqual(["Amir", "Bayu", "Zed"]);
    expect(names("name")).toEqual(["Amir", "Bayu", "Zed"]);
  });

  it("proyek terbanyak dulu", () => {
    expect(names("projects")).toEqual(["Amir", "Zed", "Bayu"]);
  });

  it("paling sibuk dulu dihitung dari hari kerja terisi", () => {
    expect(names("busy")).toEqual(["Zed", "Amir", "Bayu"]);
  });

  it("paling lowong dulu", () => {
    expect(names("free")).toEqual(["Bayu", "Amir", "Zed"]);
  });

  it("filter proyek ikut menentukan urutan, karena hanya proyek terpilih yang dihitung", () => {
    // Hanya HRIS (id 3): Zed punya 1 proyek dan 9 hari kerja, Amir 1 proyek dan 1 hari.
    const rows = build(sorted, { sort: "busy", filters: { personIds: [], projectIds: [3] } });
    expect(rows.map((r) => [r.name, r.projectCount, r.bookedDays])).toEqual([["Zed", 1, 9], ["Amir", 1, 1]]);
  });
});
