import { describe, expect, it } from "vitest";
import type { CalendarBooking, TeamCalendar } from "@/entities/calendar";
import { buildPersonRows, type PersonRow } from "./person-rows";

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

const days = (row: PersonRow) => row.segments.map((s) => `${s.startsAt.slice(8)}-${s.endsAt.slice(8)}`);
const build = (calendar: TeamCalendar = data, options: Partial<Parameters<typeof buildPersonRows>[2]> = {}) =>
  buildPersonRows(calendar, range, { splitDays: true, ...options });
const only = (bookings: CalendarBooking[], holidays: TeamCalendar["holidays"] = []) =>
  build({ ...data, holidays, people: [person(6, "Citra", bookings)] })[0]!;

describe("buildPersonRows", () => {
  it("membuat satu baris per pentester, termasuk yang kosong", () => {
    expect(build().map((r) => [r.id, r.personId, r.name])).toEqual([
      ["user:5", 5, "Budi Santoso"],
      ["user:6", 6, "Citra"],
      ["user:7", 7, "Dimas"],
    ]);
    expect(build()[2]).toMatchObject({ periods: "", segments: [], entries: [] });
  });

  it("memberi tiap orang nomor warna sendiri yang tetap saat difilter atau ada anggota baru", () => {
    expect(build().map((r) => r.color)).toEqual([0, 1, 2]);
    expect(build(data, { filters: { personId: 6, projectId: 0 } })[0]!.color).toBe(1);
    // Anggota baru (id paling besar) dapat warna berikutnya meski namanya ada di urutan pertama.
    const joined = { ...data, people: [person(12, "Aldi", []), ...data.people] };
    expect(build(joined).map((r) => [r.name, r.color])).toEqual([
      ["Aldi", 3],
      ["Budi Santoso", 0],
      ["Citra", 1],
      ["Dimas", 2],
    ]);
  });

  it("batang mengikuti hari kerjanya, putus di akhir pekan dan libur", () => {
    const [budi, citra] = build();
    expect(days(budi!)).toEqual(["04-04", "07-08", "10-11"]);
    expect(days(citra!)).toEqual(["14-15"]);
    expect(budi!.segments[0]).toMatchObject({ left: (3 / 31) * 100, width: (1 / 31) * 100 });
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
    expect(days(row)).toEqual(["01-02"]);
    expect(only([billing({ start_date: "2026-12-03", end_date: "2026-12-03" })]).periods).toBe("3 Dec");
  });

  it("mencatat proyek tiap orang", () => {
    const [budi] = build();
    expect(budi!.entries).toEqual([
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

  it("menyamarkan proyek PM lain", () => {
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
    expect(days(row)).toEqual(["14-15"]);
    expect(row.entries[0]).not.toHaveProperty("warning");
    expect(row.segments[0]).not.toHaveProperty("conflict");
  });

  it("filter pentester dan proyek menyaring baris", () => {
    expect(build(data, { filters: { personId: 6, projectId: 0 } }).map((r) => r.id)).toEqual(["user:6"]);

    const byProject = build(data, { filters: { personId: 0, projectId: 3 } });
    expect(byProject.map((r) => r.id)).toEqual(["user:5"]);
    expect(days(byProject[0]!)).toEqual(["04-04", "07-08", "10-10"]);
    expect(byProject[0]!.entries.map((e) => e.projectName)).toEqual(["VAPT HRIS"]);
  });

  it("pada skala minggu dan bulan batang tidak diputus di hari nonkerja", () => {
    expect(days(build(data, { splitDays: false })[0]!)).toEqual(["04-11"]);
  });

  it("penugasan di luar rentang diabaikan, yang seluruhnya di hari nonkerja tetap digambar", () => {
    expect(only([billing({ start_date: "2027-01-04", end_date: "2027-01-08" })])).toMatchObject({ entries: [], periods: "" });
    expect(days(only([billing({ start_date: "2026-12-05", end_date: "2026-12-06" })]))).toEqual(["05-06"]);
  });

  it("kosong bila data belum ada", () => {
    expect(buildPersonRows(undefined, range, { splitDays: true })).toEqual([]);
  });
});
