import { describe, expect, it } from "vitest";
import type { CalendarBooking, TeamCalendar } from "@/entities/calendar";
import { buildPersonRows, type CalendarBar, type CalendarLeaveBar } from "./person-rows";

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

const days = (bar: CalendarBar | CalendarLeaveBar) => bar.segments.map((s) => `${s.startsAt.slice(8)}-${s.endsAt.slice(8)}`);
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

  it("satu batang per proyek, memuat proyeknya supaya bisa diwarnai menurut proyek", () => {
    const [budi] = build();
    expect(budi!.bars.map((b) => [b.projectId, b.projectName, days(b)])).toEqual([
      [3, "VAPT HRIS", ["04-04", "07-08", "10-10"]],
      [4, "VAPT Billing", ["08-08", "10-11"]],
    ]);
    expect(budi).not.toHaveProperty("color");
    expect(budi).not.toHaveProperty("segments");
    // Rincian per asset ada di entries (untuk kartu hover dan daftar), bukan di batang.
    expect(budi!.entries[0]).not.toHaveProperty("segments");
  });

  it("beberapa asset satu proyek digabung jadi satu batang, bukan satu batang per asset", () => {
    const row = only([
      billing({ mandays_id: 1, asset_name: "Web", start_date: "2026-12-01", end_date: "2026-12-03" }),
      billing({ mandays_id: 2, asset_name: "API", start_date: "2026-12-02", end_date: "2026-12-04" }),
      billing({ mandays_id: 3, asset_name: "Mobile", start_date: "2026-12-14", end_date: "2026-12-15" }),
    ]);
    expect(row.entries.map((e) => e.asset)).toEqual(["Web", "API", "Mobile"]);
    expect(row.bars).toHaveLength(1);
    expect(row.bars[0]).toMatchObject({ projectId: 4, projectName: "VAPT Billing", lane: 0, lanes: 1 });
    expect(days(row.bars[0]!)).toEqual(["01-04", "14-15"]);
  });

  it("batang putus di akhir pekan dan libur, dengan posisi dalam persen rentang tampilan", () => {
    const [budi, citra] = build();
    expect(days(citra!.bars[0]!)).toEqual(["14-15"]);
    expect(budi!.bars[0]!.segments[0]).toMatchObject({ left: (3 / 31) * 100, width: (1 / 31) * 100 });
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
    expect(days(row.bars[0]!)).toEqual(["01-02"]);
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

  it("proyek PM lain yang disamarkan digabung jadi satu batang tanpa id", () => {
    const hidden = { masked: true, project_id: 0, project_name: "", project_code: "", asset_name: "" };
    const row = only([
      booking({ ...hidden, mandays_id: 8, start_date: "2026-12-01", end_date: "2026-12-02" }),
      booking({ ...hidden, mandays_id: 9, start_date: "2026-12-14", end_date: "2026-12-14" }),
    ]);
    expect(row.entries).toHaveLength(2);
    expect(row.bars).toHaveLength(1);
    expect(row.bars[0]).toMatchObject({ projectName: "Another project" });
    expect(row.bars[0]).not.toHaveProperty("projectId");
    expect(days(row.bars[0]!)).toEqual(["01-02", "14-14"]);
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
    expect(days(row.bars[0]!)).toEqual(["14-15"]);
    expect(row.entries[0]).not.toHaveProperty("warning");
    expect(row.bars[0]!.segments[0]).not.toHaveProperty("conflict");
  });

  it("pada skala minggu dan bulan batang tidak diputus di hari nonkerja", () => {
    expect(days(build(data, { splitDays: false })[0]!.bars[0]!)).toEqual(["04-10"]);
  });

  it("penugasan di luar rentang diabaikan, yang seluruhnya di hari nonkerja tetap digambar", () => {
    expect(only([billing({ start_date: "2027-01-04", end_date: "2027-01-08" })])).toMatchObject({ entries: [], periods: "" });
    expect(days(only([billing({ start_date: "2026-12-05", end_date: "2026-12-06" })]).bars[0]!)).toEqual(["05-06"]);
  });

  it("kosong bila data belum ada", () => {
    expect(buildPersonRows(undefined, range, { splitDays: true })).toEqual([]);
  });
});

describe("jalur batang", () => {
  it("proyek yang harinya bertumpang tindih dibagi dua jalur, yang tidak bertumpang satu jalur", () => {
    const [budi, citra] = build();
    expect(budi!.bars.map((b) => [b.projectName, b.lane, b.lanes])).toEqual([
      ["VAPT HRIS", 0, 2],
      ["VAPT Billing", 1, 2],
    ]);
    expect(citra!.bars.map((b) => [b.lane, b.lanes])).toEqual([[0, 1]]);

    const apart = only([
      booking({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-02" }),
      billing({ mandays_id: 2, start_date: "2026-12-03", end_date: "2026-12-04" }),
    ]);
    expect(apart.bars.map((b) => [b.lane, b.lanes])).toEqual([[0, 1], [0, 1]]);
  });

  it("asset satu proyek yang bertumpang tindih tidak membuat jalur baru", () => {
    const row = only([
      billing({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-10" }),
      billing({ mandays_id: 2, start_date: "2026-12-02", end_date: "2026-12-03" }),
      billing({ mandays_id: 3, start_date: "2026-12-02", end_date: "2026-12-04" }),
    ]);
    expect(row.bars.map((b) => [b.lane, b.lanes])).toEqual([[0, 1]]);
  });

  it("jalur dipakai ulang sesudah proyek di jalur itu selesai", () => {
    const row = only([
      booking({ mandays_id: 1, start_date: "2026-12-01", end_date: "2026-12-10" }),
      billing({ mandays_id: 2, start_date: "2026-12-02", end_date: "2026-12-03" }),
      booking({ mandays_id: 3, project_id: 5, project_name: "VAPT Mobile", start_date: "2026-12-04", end_date: "2026-12-05" }),
    ]);
    expect(row.bars.map((b) => [b.projectId, b.lane, b.lanes])).toEqual([[3, 0, 2], [4, 1, 2], [5, 1, 2]]);
  });

  it("proyek yang hanya bertemu di akhir pekan tidak berebut jalur karena batangnya tidak saling menimpa", () => {
    // HRIS 4–6 Des dan Billing 6–8 Des bertemu hanya hari Minggu (6), yang tidak digambar.
    const row = only([
      booking({ mandays_id: 1, start_date: "2026-12-04", end_date: "2026-12-06" }),
      billing({ mandays_id: 2, start_date: "2026-12-06", end_date: "2026-12-08" }),
    ]);
    expect(row.bars.map((b) => [days(b), b.lane, b.lanes])).toEqual([[["04-04"], 0, 1], [["07-08"], 0, 1]]);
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
    expect(days(hrisOnly[0]!.bars[0]!)).toEqual(["04-04", "07-08", "10-10"]);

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
    expect(budi!.bars.map((b) => [b.lane, b.lanes])).toEqual([[0, 1]]);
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

describe("cuti", () => {
  const withLeave = (leaves: NonNullable<TeamCalendar["people"][number]["leaves"]>, bookings: CalendarBooking[] = []) =>
    build({ ...data, people: [{ ...person(6, "Citra", bookings), leaves }] })[0]!;

  it("cuti jadi blok di baris orangnya, putus di akhir pekan dan libur seperti batang proyek", () => {
    // 3–11 Des: 5–6 akhir pekan, 9 libur.
    const row = withLeave([{ leave_id: 7, start_date: "2026-12-03", end_date: "2026-12-11", reason: "Family" }]);
    expect(row.leaves).toHaveLength(1);
    expect(row.leaves[0]).toMatchObject({ id: 7, startDate: "2026-12-03", endDate: "2026-12-11", reason: "Family" });
    expect(days(row.leaves[0]!)).toEqual(["03-04", "07-08", "10-11"]);
  });

  it("cuti yang melewati rentang tampilan dipotong, yang di luar rentang diabaikan", () => {
    const row = withLeave([
      { leave_id: 1, start_date: "2026-11-27", end_date: "2026-12-02", reason: "" },
      { leave_id: 2, start_date: "2027-01-05", end_date: "2027-01-06", reason: "" },
    ]);
    expect(row.leaves.map((l) => [l.id, days(l)])).toEqual([[1, ["01-02"]]]);
    expect(row.leaves[0]!.startDate).toBe("2026-11-27");
  });

  it("tanpa data cuti dari server baris tetap jalan dengan cuti kosong", () => {
    expect(build()[0]!.leaves).toEqual([]);
  });

  it("cuti tidak mengubah jumlah proyek maupun hari terisi, dan tidak menyembunyikan proyek", () => {
    const row = withLeave(
      [{ leave_id: 1, start_date: "2026-12-14", end_date: "2026-12-15", reason: "" }],
      [billing({ mandays_id: 3, start_date: "2026-12-14", end_date: "2026-12-15" })],
    );
    expect(row).toMatchObject({ projectCount: 1, bookedDays: 2 });
    expect(row.bars).toHaveLength(1);
    expect(row.leaves).toHaveLength(1);
  });
});
