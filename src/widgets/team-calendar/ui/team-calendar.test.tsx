import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps, ComponentType, ReactNode } from "react";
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

function mount(calendar: CalendarData | undefined = data, extra: Partial<ComponentProps<typeof TeamCalendar>> = {}) {
  return render(
    <MemoryRouter initialEntries={["/calendar"]}>
      <Routes>
        <Route
          path="/calendar"
          element={
            <TeamCalendar data={calendar} isLoading={false} schedule={schedule} onScheduleChange={onScheduleChange} {...extra} />
          }
        />
        <Route path="/projects/:projectId" element={<ProjectStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

const row = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)!;
const chartOf = (id: string) => row(id).querySelector<HTMLElement>(".wx-bar")!;
const segments = (id: string) => [...row(id).querySelectorAll<HTMLElement>('[data-slot="calendar-segment"]')];
const segmentsOf = (id: string, project: string) => segments(id).filter((s) => s.dataset.project === project);
const fill = (el: Element) => el.className.split(" ").find((c) => c.startsWith("bg-"));
const region = () => screen.getByRole("region", { name: "Team schedule" });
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
    expect(within(row("user:5")).getByText("4–11 Dec")).toBeInTheDocument();
    expect(within(row("user:7")).getByText("Free")).toBeInTheDocument();
    // Proyeknya tidak ditulis di baris; hanya ada di keterangan warna, kartu hover, dan daftar yang diklik.
    expect(within(row("user:5")).queryByText(/VAPT HRIS|Another project/)).not.toBeInTheDocument();
  });

  it("memutus batang tiap penugasan di hari nonkerja, tanpa tanda bahaya", () => {
    mount();
    // HRIS (4–10 Des) lalu proyek PM lain (8–11 Des); 5–6 akhir pekan, 9 libur.
    expect(segments("user:5").map((s) => [s.dataset.start, s.dataset.end])).toEqual([
      ["2026-12-04", "2026-12-04"],
      ["2026-12-07", "2026-12-08"],
      ["2026-12-10", "2026-12-10"],
      ["2026-12-08", "2026-12-08"],
      ["2026-12-10", "2026-12-11"],
    ]);
    expect(row("user:5").querySelector("svg")).toBeNull();
    expect(screen.queryByText(/conflict/i)).not.toBeInTheDocument();
    expect(segments("user:7")).toHaveLength(0);
  });

  it("memberi warna menurut proyek: proyek yang sama satu warna, siapa pun pentesternya", () => {
    const eka = {
      sys_user_id: 12, name: "Eka", workdays: 22,
      bookings: [
        booking({ mandays_id: 9 }),
        booking({ mandays_id: 10, project_id: 4, project_name: "VAPT Billing", start_date: "2026-12-14", end_date: "2026-12-15" }),
      ],
    };
    mount({ ...data, people: [...data.people, eka] });

    expect(fill(segmentsOf("user:5", "3")[0]!)).toBeDefined();
    // HRIS: Budi dan Eka sewarna. Billing: warnanya lain dari HRIS.
    expect(fill(segmentsOf("user:12", "3")[0]!)).toBe(fill(segmentsOf("user:5", "3")[0]!));
    expect(fill(segmentsOf("user:12", "4")[0]!)).not.toBe(fill(segmentsOf("user:12", "3")[0]!));
    // Semua batang satu penugasan sewarna.
    expect(new Set(segmentsOf("user:5", "3").map(fill)).size).toBe(1);
  });

  it("proyek PM lain yang disamarkan abu-abu, dan tidak ada lagi titik warna di samping nama", () => {
    mount();
    expect(fill(segmentsOf("user:5", "hidden")[0]!)).toBe("bg-border-strong");
    expect(fill(segmentsOf("user:5", "3")[0]!)).not.toBe("bg-border-strong");
    expect(document.querySelector('[data-slot="person-color"]')).toBeNull();
  });

  it("penugasan yang bertumpang tindih berbagi tinggi baris, yang sendirian memenuhinya", () => {
    mount();
    const [hris, hidden] = [segmentsOf("user:5", "3")[0]!, segmentsOf("user:5", "hidden")[0]!];
    expect([hris.dataset.lane, hris.dataset.lanes]).toEqual(["0", "2"]);
    expect([hidden.dataset.lane, hidden.dataset.lanes]).toEqual(["1", "2"]);
    expect(hris.style.top).toBe("0%");
    expect(hris.style.height).toBe("50%");
    expect(hidden.style.top).toBe("50%");

    const eka = { sys_user_id: 12, name: "Eka", workdays: 22, bookings: [booking({ mandays_id: 9 })] };
    cleanup();
    mount({ ...data, people: [eka] });
    expect(segments("user:12")[0]!.style.height).toBe("100%");
  });

  it("keterangan di bawah kalender mendaftar proyek yang tampil beserta warnanya", () => {
    mount();
    const legend = screen.getByRole("list", { name: "Projects in this range" });
    const items = within(legend).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["VAPT HRIS", "Another project"]);
    expect(fill(items[0]!.querySelector("[data-slot='legend-swatch']")!)).toBe(fill(segmentsOf("user:5", "3")[0]!));
    expect(fill(items[1]!.querySelector("[data-slot='legend-swatch']")!)).toBe("bg-border-strong");
  });

  it("tidak ada keterangan proyek bila tidak ada penugasan", () => {
    mount({ ...data, people: [data.people[1]!] });
    expect(screen.queryByRole("list", { name: "Projects in this range" })).not.toBeInTheDocument();
  });

  it("menampilkan jumlah proyek di samping nama supaya urutannya terbaca", () => {
    mount();
    expect(within(row("user:5")).getByText("2 projects")).toBeInTheDocument();
    expect(within(row("user:7")).getByText("0 projects")).toBeInTheDocument();
  });

  it("hover nama atau batang menampilkan proyek orang itu beserta warnanya", () => {
    mount();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.pointerMove(segmentsOf("user:5", "3")[0]!, { clientX: 100, clientY: 100 });
    const card = screen.getByRole("tooltip");
    expect(card).toHaveTextContent("Budi Santoso");
    expect(card).toHaveTextContent("VAPT HRIS");
    expect(card).toHaveTextContent("Portal · 4 Dec 2026 – 10 Dec 2026 · 4 MD");
    expect(card).toHaveTextContent("Another project");
    const swatches = [...card.querySelectorAll("[data-slot='legend-swatch']")];
    expect(swatches.map(fill)).toEqual([fill(segmentsOf("user:5", "3")[0]!), "bg-border-strong"]);

    fireEvent.pointerMove(nameButton("user:7"), { clientX: 120, clientY: 140 });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Dimas");
    expect(screen.getByRole("tooltip")).toHaveTextContent("No assignments in this range.");
  });

  it("beberapa asset satu proyek jadi satu batang, dan kartu hover menulis proyeknya sekali dengan asset-assetnya", () => {
    const eka = {
      sys_user_id: 12, name: "Eka", workdays: 22,
      bookings: [
        booking({ mandays_id: 20, asset_name: "Web", start_date: "2026-12-14", end_date: "2026-12-16" }),
        booking({ mandays_id: 21, asset_name: "API", start_date: "2026-12-15", end_date: "2026-12-17", allocated_mandays: 3 }),
      ],
    };
    mount({ ...data, people: [eka] });
    // Satu batang gabungan 14–17 Des, satu jalur, bukan satu garis per asset.
    expect(segments("user:12").map((s) => [s.dataset.start, s.dataset.end, s.dataset.lanes])).toEqual([["2026-12-14", "2026-12-17", "1"]]);

    fireEvent.pointerMove(nameButton("user:12"), { clientX: 100, clientY: 100 });
    const card = screen.getByRole("tooltip");
    expect(within(card).getAllByRole("listitem")).toHaveLength(1);
    expect(within(card).getAllByText("VAPT HRIS")).toHaveLength(1);
    expect(card).toHaveTextContent("Web · 14 Dec 2026 – 16 Dec 2026 · 4 MD");
    expect(card).toHaveTextContent("API · 15 Dec 2026 – 17 Dec 2026 · 3 MD");
  });

  it("cuti digambar sebagai blok arsir di baris orangnya, dengan keterangan, kartu hover, dan daftar klik", () => {
    const eka = {
      sys_user_id: 12, name: "Eka", workdays: 22,
      bookings: [booking({ mandays_id: 20, start_date: "2026-12-14", end_date: "2026-12-15" })],
      leaves: [{ leave_id: 9, start_date: "2026-12-16", end_date: "2026-12-17", reason: "Family" }],
    };
    const solo = { sys_user_id: 13, name: "Gita", workdays: 22, bookings: [], leaves: [{ leave_id: 10, start_date: "2026-12-21", end_date: "2026-12-21", reason: "" }] };
    mount({ ...data, people: [eka, solo] });

    const leave = (id: string) => [...row(id).querySelectorAll<HTMLElement>('[data-slot="leave-segment"]')];
    expect(leave("user:12").map((l) => [l.dataset.start, l.dataset.end])).toEqual([["2026-12-16", "2026-12-17"]]);
    expect(leave("user:12")[0]).toHaveClass("vapt-leave-hatch");
    expect(screen.getAllByText("Leave").length).toBeGreaterThan(0);

    fireEvent.pointerMove(nameButton("user:12"), { clientX: 100, clientY: 100 });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Leave");
    expect(screen.getByRole("tooltip")).toHaveTextContent("16 Dec 2026 – 17 Dec 2026 · Family");

    // Orang yang hanya cuti tidak dibilang "No assignments".
    fireEvent.pointerMove(nameButton("user:13"), { clientX: 100, clientY: 100 });
    expect(screen.getByRole("tooltip")).toHaveTextContent("21 Dec 2026");
    expect(screen.getByRole("tooltip")).not.toHaveTextContent("No assignments");

    fireEvent.click(nameButton("user:12"));
    expect(within(screen.getByRole("dialog", { name: "Eka" })).getByText("Leave")).toBeInTheDocument();
  });

  it("hari cuti menutupi batang proyek, jadi abu-abu di hari itu saja", () => {
    const fara = {
      sys_user_id: 14, name: "Fara", workdays: 22,
      bookings: [booking({ mandays_id: 30, start_date: "2026-12-14", end_date: "2026-12-18" })],
      leaves: [{ leave_id: 11, start_date: "2026-12-16", end_date: "2026-12-17", reason: "" }],
    };
    mount({ ...data, people: [fara] });
    const bar = row("user:14").querySelector('[data-slot="calendar-segment"]')!;
    const leave = row("user:14").querySelector<HTMLElement>('[data-slot="leave-segment"]')!;
    // Yang digambar belakangan menimpa yang lebih dulu.
    expect(bar.compareDocumentPosition(leave) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(leave).toHaveClass("inset-y-0");
    expect([leave.dataset.start, leave.dataset.end]).toEqual(["2026-12-16", "2026-12-17"]);
  });

  it("tanpa cuti tidak ada keterangan Leave", () => {
    mount();
    expect(row("user:5").querySelector('[data-slot="leave-segment"]')).toBeNull();
    expect(screen.queryByText("Leave")).not.toBeInTheDocument();
  });

  it("kartu hover memotong daftar yang panjang dan menunjuk ke daftar lengkap", () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      booking({ mandays_id: 20 + i, project_id: 30 + i, project_name: `Project ${i + 1}` }),
    );
    mount({ ...data, people: [{ sys_user_id: 12, name: "Eka", workdays: 22, bookings: many }] });
    fireEvent.pointerMove(nameButton("user:12"), { clientX: 100, clientY: 100 });
    const card = screen.getByRole("tooltip");
    expect(within(card).getAllByRole("listitem")).toHaveLength(6);
    expect(card).toHaveTextContent("Project 6");
    expect(card).not.toHaveTextContent("Project 7");
    expect(card).toHaveTextContent("+2 more. Click the name to see all.");
  });

  it("kartu hover hilang saat kursor pergi, dan tidak muncul di area kosong", () => {
    mount();
    fireEvent.pointerMove(nameButton("user:5"), { clientX: 100, clientY: 100 });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.pointerMove(chartOf("user:7"), { clientX: 400, clientY: 100 });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.pointerMove(nameButton("user:5"), { clientX: 100, clientY: 100 });
    fireEvent.pointerLeave(region());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("urutan baris mengikuti pilihan sort", () => {
    const calendar: CalendarData = {
      ...data,
      people: [
        { sys_user_id: 1, name: "Zed", workdays: 22, bookings: [booking({ mandays_id: 1 })] },
        {
          sys_user_id: 2, name: "Amir", workdays: 22,
          bookings: [booking({ mandays_id: 2, start_date: "2026-12-14", end_date: "2026-12-14" }), booking({ mandays_id: 3, project_id: 4, project_name: "VAPT Billing", start_date: "2026-12-15", end_date: "2026-12-15" })],
        },
        { sys_user_id: 3, name: "Bayu", workdays: 22, bookings: [] },
      ],
    };
    const order = () => (gantt.props as GanttProps).tasks.map((t) => t.id);
    mount(calendar);
    expect(order()).toEqual(["user:2", "user:3", "user:1"]);
    cleanup();
    mount(calendar, { sort: "projects" });
    expect(order()).toEqual(["user:2", "user:1", "user:3"]);
    cleanup();
    mount(calendar, { sort: "busy" });
    expect(order()).toEqual(["user:1", "user:2", "user:3"]);
    cleanup();
    mount(calendar, { sort: "free" });
    expect(order()).toEqual(["user:3", "user:2", "user:1"]);
  });

  it("filter menyaring baris dan keterangannya", () => {
    mount(data, { filters: { personIds: [], projectIds: [3] } });
    expect((gantt.props as GanttProps).tasks.map((t) => t.id)).toEqual(["user:5"]);
    expect(segments("user:5").every((s) => s.dataset.project === "3")).toBe(true);
    expect(within(screen.getByRole("list", { name: "Projects in this range" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("klik nama menampilkan proyek yang dikerjakan orang itu", () => {
    mount();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(nameButton("user:5"));
    const dialog = screen.getByRole("dialog", { name: "Budi Santoso" });
    expect(within(dialog).getByRole("link", { name: "VAPT HRIS" })).toHaveAttribute("href", "/projects/3");
    expect(dialog).toHaveTextContent("Portal · 4 Dec 2026 – 10 Dec 2026 · 4 MD");
    expect(dialog).not.toHaveTextContent(/conflict/i);
    // Proyek PM lain tampil tanpa tautan.
    expect(within(dialog).getByText("Another project")).toBeInTheDocument();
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
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("memberi tahu bila orangnya tidak punya penugasan", () => {
    mount();
    fireEvent.click(nameButton("user:7"));
    expect(screen.getByRole("dialog", { name: "Dimas" })).toHaveTextContent("No assignments in this range.");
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
    expect(screen.getByRole("list", { name: "Holidays in this range" })).toHaveTextContent("9 Dec 2026 · Libur kantor");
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
    expect(name).toHaveTextContent("4–11 Dec");
    fireEvent.scroll(screen.getByTestId("calendar-gantt"), { target: { scrollLeft: 120 } });
    expect(screen.getByRole("region", { name: "Team schedule" }).style.getPropertyValue("--calendar-scroll")).toBe("120px");
    expect(name.style.transform).toBe("translateX(var(--calendar-scroll, 0px))");
    fireEvent.click(name);
    expect(screen.getByRole("dialog", { name: "Budi Santoso" })).toBeInTheDocument();
  });

  it("memberi tahu bila tidak ada pentester yang cocok", () => {
    mount({ ...data, people: [] });
    expect(screen.getByText("No matching schedule")).toBeInTheDocument();
    expect(screen.queryByTestId("calendar-gantt")).not.toBeInTheDocument();
  });
});
