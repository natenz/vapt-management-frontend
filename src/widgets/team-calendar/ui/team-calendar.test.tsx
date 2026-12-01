import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarBooking, TeamCalendar as CalendarData } from "@/entities/calendar";
import type { ScheduleRangeValue } from "@/features/schedule-range";
import { TODAY_CELL_CLASS, WEEKEND_CELL_CLASS } from "@/shared/ui/svar-gantt";
import { TeamCalendar } from "./team-calendar";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

type Row = { id: string };
type GanttProps = {
  displayMode: string;
  tasks: Row[];
  columns: { id: string; cell?: ComponentType<{ row: Row }> }[];
  taskTemplate: ComponentType<{ data: Row }>;
  highlightTime: (date: Date, unit: string) => string;
};

const gantt = vi.hoisted(() => ({ props: null as unknown }));

// SVAR menggambar ke kanvas berukuran nyata; di jsdom cukup render sel dan batang tiap task.
vi.mock("@svar-ui/react-gantt", () => ({
  Gantt: (props: GanttProps) => {
    gantt.props = props;
    const Bar = props.taskTemplate;
    return (
      <div data-testid="calendar-gantt" className="wx-chart">
        {props.tasks.map((t) => (
          <div key={t.id} data-row-id={t.id}>
            {props.columns.map((c) => (c.cell ? <c.cell key={c.id} row={t} /> : null))}
            <div className="wx-bar">
              <Bar data={t} />
            </div>
          </div>
        ))}
      </div>
    );
  },
  Willow: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@svar-ui/react-gantt/all.css", () => ({}));

const booking = (over: Partial<CalendarBooking> = {}): CalendarBooking => ({
  mandays_id: 1, project_id: 3, project_name: "VAPT HRIS", project_code: "PRJ-3", asset_name: "Portal",
  start_date: "2026-12-04", end_date: "2026-12-10", allocated_mandays: 4, masked: false, warnings: ["other_project"], ...over,
});

const data: CalendarData = {
  from: "2026-12-01",
  to: "2026-12-31",
  holidays: [{ holiday_id: 1, date: "2026-12-09", name: "Libur kantor" }],
  people: [
    {
      sys_user_id: 5, name: "Budi Santoso", workdays: 22,
      bookings: [
        booking(),
        booking({
          mandays_id: 2, masked: true, project_id: 0, project_name: "", project_code: "", asset_name: "",
          start_date: "2026-12-08", end_date: "2026-12-11",
        }),
      ],
    },
    { sys_user_id: 7, name: "Dimas", workdays: 22, bookings: [] },
  ],
};

const schedule: ScheduleRangeValue = {
  granularity: "day",
  range: { start: new Date(2026, 11, 1), end: new Date(2026, 11, 31) },
};

function ProjectStub() {
  return <p>Detail proyek {useParams().projectId}</p>;
}

const onScheduleChange = vi.fn();

function mount(calendar: CalendarData | undefined = data) {
  return render(
    <MemoryRouter initialEntries={["/calendar"]}>
      <Routes>
        <Route
          path="/calendar"
          element={<TeamCalendar data={calendar} isLoading={false} schedule={schedule} onScheduleChange={onScheduleChange} />}
        />
        <Route path="/projects/:projectId" element={<ProjectStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

const row = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)!;
const chartOf = (id: string) => row(id).querySelector<HTMLElement>(".wx-bar")!;
const segments = (id: string) => [...row(id).querySelectorAll<HTMLElement>('[data-slot="calendar-segment"]')];
const nameButton = (id: string) => within(row(id)).getAllByRole("button")[0]!;
const narrow = () =>
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

describe("TeamCalendar (Gantt per pentester)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 9)); // Rabu, 2 Des 2026
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("menampilkan nama pentester dan dari tanggal berapa sampai berapa dia bekerja", () => {
    mount();
    expect((gantt.props as GanttProps).tasks.map((t) => t.id)).toEqual(["user:5", "user:7"]);
    expect(within(row("user:5")).getByText("Budi Santoso")).toBeInTheDocument();
    expect(within(row("user:5")).getByText("4–11 Des")).toBeInTheDocument();
    expect(within(row("user:7")).getByText("Kosong")).toBeInTheDocument();
    expect(screen.queryByText(/VAPT HRIS|Proyek lain/)).not.toBeInTheDocument();
  });

  it("memutus batang di hari nonkerja, tanpa tanda bahaya", () => {
    mount();
    expect(segments("user:5").map((s) => [s.dataset.start, s.dataset.end])).toEqual([
      ["2026-12-04", "2026-12-04"],
      ["2026-12-07", "2026-12-08"],
      ["2026-12-10", "2026-12-11"],
    ]);
    // Satu warna untuk semua batang, tanpa ikon atau keterangan bentrok.
    expect(new Set(segments("user:5").map((s) => s.className)).size).toBe(1);
    expect(row("user:5").querySelector("svg")).toBeNull();
    expect(screen.queryByText(/bentrok/i)).not.toBeInTheDocument();
    expect(segments("user:7")).toHaveLength(0);
  });

  it("memberi tiap pentester warna sendiri, juga untuk yang baru ditambahkan", () => {
    const added = { sys_user_id: 12, name: "Eka", workdays: 22, bookings: [booking({ mandays_id: 9 })] };
    mount({ ...data, people: [...data.people, added] });
    const fill = (el: Element) => el.className.split(" ").find((c) => c.startsWith("bg-"));
    const dot = (id: string) => row(id).querySelector('[data-slot="person-color"]')!;

    expect(fill(segments("user:5")[0]!)).toBeDefined();
    expect(fill(segments("user:12")[0]!)).not.toBe(fill(segments("user:5")[0]!));
    // Titik di samping nama sewarna dengan batangnya.
    expect(fill(dot("user:5"))).toBe(fill(segments("user:5")[0]!));
    expect(fill(dot("user:12"))).toBe(fill(segments("user:12")[0]!));
  });

  it("klik nama menampilkan proyek yang dikerjakan orang itu", () => {
    mount();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(nameButton("user:5"));
    const dialog = screen.getByRole("dialog", { name: "Budi Santoso" });
    expect(within(dialog).getByRole("link", { name: "VAPT HRIS" })).toHaveAttribute("href", "/projects/3");
    expect(dialog).toHaveTextContent("Portal · 4 Des 2026 – 10 Des 2026 · 4 MD");
    expect(dialog).not.toHaveTextContent(/bentrok/i);
    // Proyek PM lain tampil tanpa tautan.
    expect(within(dialog).getByText("Proyek lain")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("link")).toHaveLength(1);
  });

  it("klik batang membuka daftar yang sama, dan tautannya ke detail proyek", () => {
    mount();
    fireEvent.click(segments("user:5")[0]!);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("link", { name: "VAPT HRIS" }));
    expect(screen.getByText("Detail proyek 3")).toBeInTheDocument();
  });

  it("bisa ditutup, dan area chart yang kosong tidak membukanya", () => {
    mount();
    fireEvent.click(chartOf("user:7"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(nameButton("user:5"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Tutup" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("memberi tahu bila orangnya tidak punya penugasan", () => {
    mount();
    fireEvent.click(nameButton("user:7"));
    expect(screen.getByRole("dialog", { name: "Dimas" })).toHaveTextContent("Tidak ada penugasan di rentang ini.");
  });

  it("mengarsir akhir pekan dan hari libur, dan menandai hari ini, pada skala harian", () => {
    mount();
    const { highlightTime } = gantt.props as GanttProps;
    expect(highlightTime(new Date(2026, 11, 5), "day")).toBe(WEEKEND_CELL_CLASS);
    expect(highlightTime(new Date(2026, 11, 9), "day")).toBe(WEEKEND_CELL_CLASS);
    expect(highlightTime(new Date(2026, 11, 2), "day")).toBe(TODAY_CELL_CLASS);
    expect(highlightTime(new Date(2026, 11, 8), "day")).toBe("");
    expect(highlightTime(new Date(2026, 11, 1), "month")).toBe("");
  });

  it("menyebut nama hari libur yang diarsir", () => {
    mount();
    expect(screen.getByRole("list", { name: "Hari libur di rentang ini" })).toHaveTextContent("9 Des 2026 · Libur kantor");
  });

  it("di layar lebar nama ada di kolom, bukan di chart", () => {
    mount();
    expect((gantt.props as GanttProps).displayMode).toBe("all");
    expect(within(chartOf("user:5")).queryByText("Budi Santoso")).not.toBeInTheDocument();
  });

  it("di layar sempit hanya chart yang tampil, dengan nama di barisnya yang ikut bergeser dan bisa diklik", () => {
    narrow();
    mount();
    expect((gantt.props as GanttProps).displayMode).toBe("chart");
    const name = within(chartOf("user:5")).getByRole("button", { name: /Budi Santoso/ });
    expect(name).toHaveTextContent("4–11 Des");
    fireEvent.scroll(screen.getByTestId("calendar-gantt"), { target: { scrollLeft: 120 } });
    expect(screen.getByRole("region", { name: "Jadwal tim" }).style.getPropertyValue("--calendar-scroll")).toBe("120px");
    expect(name.style.transform).toBe("translateX(var(--calendar-scroll, 0px))");
    fireEvent.click(name);
    expect(screen.getByRole("dialog", { name: "Budi Santoso" })).toBeInTheDocument();
  });

  it("memberi tahu bila tidak ada pentester yang cocok", () => {
    mount({ ...data, people: [] });
    expect(screen.getByText("Tidak ada jadwal yang cocok")).toBeInTheDocument();
    expect(screen.queryByTestId("calendar-gantt")).not.toBeInTheDocument();
  });
});
