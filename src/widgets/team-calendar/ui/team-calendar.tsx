/**
 * Kalender tim berbentuk Gantt (SVAR, sama dengan timeline Resource dan Proyek): satu baris per
 * pentester dengan warnanya sendiri, akhir pekan dan hari libur diarsir. Proyeknya tampil saat nama
 * atau batang diklik.
 */
import { Gantt, Willow } from "@svar-ui/react-gantt";
import type { IApi, IColumnConfig, ITask } from "@svar-ui/react-gantt";
import { isWeekend, max, startOfDay, subDays } from "date-fns";
import { CalendarCheck, CalendarOff } from "lucide-react";
import { createContext, useContext, useMemo, useRef, useState } from "react";
import type { MouseEvent, UIEvent } from "react";
import { Link } from "react-router";
import type { TeamCalendar as CalendarData } from "@/entities/calendar";
import type { ScheduleRangeValue } from "@/features/schedule-range";
import { cn } from "@/shared/lib/cn";
import { formatDateRangeLabel } from "@/shared/lib/date-range";
import { fmtDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  TODAY_CELL_CLASS,
  WEEKEND_CELL_CLASS,
  exclusiveEnd,
  getTimelineScales,
  isCurrentPeriod,
  useColorScheme,
  useMediaQuery,
} from "@/shared/ui/svar-gantt";
import {
  buildPersonRows,
  currentMonthSchedule,
  toIsoDate,
  type CalendarFilters,
  type PersonRow,
} from "../model/person-rows";

const CELL_HEIGHT = 44;
const SCALE_HEIGHT = 32;
/** Sel hari lebih rapat dari timeline lain supaya satu bulan muat di layar lebar. */
const DAY_CELL_WIDTH = 28;
/** Ruang untuk scrollbar horizontal dan garis tepi agar baris terakhir tidak tertutup. */
const CHART_PADDING = 28;

/** Warna per orang, otomatis menurut urutannya; berulang setelah orang ke-10. Merah sengaja tidak dipakai. */
const PERSON_COLORS = [
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-violet-500",
  "bg-cyan-500",
  "bg-orange-500",
  "bg-fuchsia-500",
  "bg-lime-500",
  "bg-indigo-500",
  "bg-teal-500",
];

const colorOf = (row: PersonRow) => PERSON_COLORS[row.color % PERSON_COLORS.length];

/** Data baris dan pengaturan batang; taskTemplate SVAR tidak menerima props tambahan. */
const CalendarContext = createContext<{ rows: ReadonlyMap<string, PersonRow>; showNames: boolean }>({
  rows: new Map(),
  showNames: false,
});

/** Task SVAR hanya membawa nilai primitif dan Date; isi barisnya diambil dari context. */
type CalendarTask = { id: string; rowId: string; text: string; start: Date; end: Date; type: "task" };

export interface TeamCalendarProps {
  data: CalendarData | undefined;
  isLoading: boolean;
  schedule: ScheduleRangeValue;
  onScheduleChange: (next: ScheduleRangeValue) => void;
  filters?: CalendarFilters;
}

export function TeamCalendar({ data, isLoading, schedule, onScheduleChange, filters }: TeamCalendarProps) {
  const colorScheme = useColorScheme();
  const isWide = useMediaQuery("(min-width: 768px)");
  const apiRef = useRef<IApi | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const { granularity, range } = schedule;
  const rows = useMemo(
    () => buildPersonRows(data, range, { splitDays: granularity === "day", filters }),
    [data, range, granularity, filters],
  );
  const tasks = useMemo<CalendarTask[]>(
    () =>
      rows.map((row) => ({
        id: row.id,
        rowId: row.id,
        text: row.name,
        // Sepanjang rentang: potongan batang diposisikan dalam persen rentang tampilan.
        start: startOfDay(range.start),
        end: exclusiveEnd(startOfDay(range.end)),
        type: "task",
      })),
    [rows, range],
  );
  const holidays = useMemo(() => data?.holidays ?? [], [data]);
  const holidayDates = useMemo(() => holidays.map((h) => h.date.slice(0, 10)), [holidays]);
  const barContext = useMemo(
    () => ({ rows: new Map(rows.map((row) => [row.id, row])), showNames: !isWide }),
    [rows, isWide],
  );
  const { scales, cellWidth } = useMemo(() => getTimelineScales(granularity), [granularity]);

  const today = new Date();
  const isInRange = (date: Date) => date >= range.start && date < exclusiveEnd(range.end);

  const handleInit = (api: IApi) => {
    apiRef.current = api;
    if (isInRange(new Date())) setTimeout(() => scrollToToday(api), 0);
  };

  /** Sisakan seminggu ke belakang agar penugasan yang sedang berjalan tetap kelihatan. */
  const scrollToToday = (api: IApi) =>
    api.exec("scroll-chart", { date: max([startOfDay(range.start), subDays(new Date(), 7)]) });

  const handleToday = () => {
    if (isInRange(today)) {
      if (apiRef.current) scrollToToday(apiRef.current);
      return;
    }
    onScheduleChange({ ...currentMonthSchedule(today), granularity });
  };

  // SVAR membungkus batang dalam kontainer overflow sendiri, jadi `position: sticky` tidak jalan;
  // posisi geser chart diteruskan lewat variabel CSS untuk label nama di layar sempit.
  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.classList.contains("wx-chart")) {
      event.currentTarget.style.setProperty("--calendar-scroll", `${target.scrollLeft}px`);
    }
  };

  /** Nama dan potongan batang membawa data-person; area kosong tidak membuka apa pun. */
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-person]")?.dataset.person;
    if (id) setOpenId(id);
  };

  // Layar sempit hanya menampilkan chart; nama pentester digambar di barisnya.
  const columns: IColumnConfig[] = [{ id: "text", header: "Pentester", flexgrow: 1, width: 220, cell: PersonCell }];

  if (isLoading) return <Skeleton className="h-96" />;

  const openRow = openId ? barContext.rows.get(openId) : undefined;

  const ganttKey = [
    colorScheme,
    isWide,
    granularity,
    range.start.getTime(),
    range.end.getTime(),
    tasks.map((t) => t.id).join(","),
  ].join("|");
  const chartHeight = SCALE_HEIGHT * scales.length + CELL_HEIGHT * tasks.length + CHART_PADDING;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Legend />
        <Button type="button" variant="quiet" onClick={handleToday} className="h-9 gap-1.5 px-3 text-xs">
          <CalendarCheck aria-hidden />
          Hari ini
        </Button>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-md border border-border bg-surface">
          <EmptyState
            icon={<CalendarOff />}
            title="Tidak ada jadwal yang cocok"
            description="Ubah filter atau pilih rentang tanggal lain."
          />
        </div>
      ) : (
        <CalendarContext.Provider value={barContext}>
          <div
            data-slot="team-calendar-chart"
            role="region"
            aria-label="Jadwal tim"
            className="vapt-gantt min-w-0 overflow-hidden rounded-md border border-border bg-surface [&_.wx-willow-theme]:h-full"
            data-theme={colorScheme}
            style={{ height: `min(${chartHeight}px, max(480px, calc(100vh - 320px)))` }}
            onClick={handleClick}
            onScrollCapture={handleScroll}
          >
            <Willow fonts={false}>
              <Gantt
                key={ganttKey}
                init={handleInit}
                readonly
                tasks={tasks as unknown as ITask[]}
                scales={scales}
                start={range.start}
                end={exclusiveEnd(range.end)}
                autoScale={false}
                lengthUnit="day"
                cellWidth={granularity === "day" ? DAY_CELL_WIDTH : cellWidth}
                cellHeight={CELL_HEIGHT}
                scaleHeight={SCALE_HEIGHT}
                columns={columns}
                gridWidth={220}
                displayMode={isWide ? "all" : "chart"}
                taskTemplate={CalendarBar}
                highlightTime={(date, unit) => {
                  if (unit !== granularity) return "";
                  if (isCurrentPeriod(date, unit, today)) return TODAY_CELL_CLASS;
                  const off = unit === "day" && (isWeekend(date) || holidayDates.includes(toIsoDate(date)));
                  return off ? WEEKEND_CELL_CLASS : "";
                }}
              />
            </Willow>
          </div>
        </CalendarContext.Provider>
      )}

      {holidays.length > 0 ? (
        <ul aria-label="Hari libur di rentang ini" className="flex flex-wrap gap-2 text-caption text-ink-muted">
          {holidays.map((h) => (
            <li key={h.holiday_id} className="rounded-xs bg-info-bg px-2 py-0.5">
              {fmtDate(h.date)} · {h.name}
            </li>
          ))}
        </ul>
      ) : null}

      {/* Di luar kontainer chart agar klik di dalam dialog tidak diteruskan ke handler chart. */}
      <Dialog open={Boolean(openRow)} onOpenChange={(open) => (open ? undefined : setOpenId(null))}>
        {openRow ? <PersonProjects row={openRow} rangeLabel={formatDateRangeLabel(range)} /> : null}
      </Dialog>
    </div>
  );
}

/* ---------- Sel grid ---------- */

function PersonCell(props: { row: unknown }) {
  const task = props.row as CalendarTask;
  const row = useContext(CalendarContext).rows.get(task.rowId);
  if (!row) return null;
  return (
    <button
      type="button"
      data-person={row.id}
      title={row.periods || undefined}
      className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xs pr-2 text-left leading-4 focus-ring"
    >
      <ColorDot row={row} />
      <span className="flex min-w-0 flex-col items-start">
        <span className="max-w-full truncate text-xs font-medium text-ink">{row.name}</span>
        {row.periods ? (
          <span className="max-w-full truncate text-[11px] text-ink-muted tabular-nums">{row.periods}</span>
        ) : (
          <span className="rounded-xs bg-success-bg px-1.5 text-[10px] text-success">Kosong</span>
        )}
      </span>
    </button>
  );
}

function ColorDot({ row }: { row: PersonRow }) {
  return <span data-slot="person-color" aria-hidden className={cn("size-2.5 shrink-0 rounded-full", colorOf(row))} />;
}

/* ---------- Batang ---------- */

function CalendarBar({ data }: { data: ITask }) {
  const { rows, showNames } = useContext(CalendarContext);
  const row = rows.get((data as unknown as CalendarTask).rowId);
  if (!row) return null;

  return (
    <div className="absolute inset-0 cursor-default">
      {showNames ? (
        <button
          type="button"
          data-person={row.id}
          className="absolute top-0 left-0 flex cursor-pointer items-center gap-1 pl-1.5 text-[11px] leading-4 whitespace-nowrap text-ink focus-ring"
          style={{ transform: "translateX(var(--calendar-scroll, 0px))" }}
        >
          <ColorDot row={row} />
          <span className="font-medium">{row.name}</span>
          <span className="text-ink-muted"> · {row.periods || "Kosong"}</span>
        </button>
      ) : null}
      {row.segments.map((segment) => (
        <span
          key={segment.startsAt}
          data-slot="calendar-segment"
          data-person={row.id}
          data-start={segment.startsAt}
          data-end={segment.endsAt}
          className={cn("absolute cursor-pointer rounded-sm", showNames ? "bottom-0 h-4" : "inset-y-0.5", colorOf(row))}
          style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
        />
      ))}
    </div>
  );
}

/* ---------- Keterangan dan daftar proyek ---------- */

function Legend() {
  return (
    <p className="flex items-center gap-1.5 text-caption text-ink-muted">
      <span className="inline-block size-3 rounded-xs border border-border bg-info-bg" aria-hidden />
      Libur / akhir pekan
    </p>
  );
}

function PersonProjects({ row, rangeLabel }: { row: PersonRow; rangeLabel: string }) {
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{row.name}</DialogTitle>
        <DialogDescription>Penugasan {rangeLabel}</DialogDescription>
      </DialogHeader>
      {row.entries.length === 0 ? (
        <p className="mt-4 text-body-sm text-ink-muted">Tidak ada penugasan di rentang ini.</p>
      ) : (
        <ul className="mt-4 flex max-h-[50vh] flex-col divide-y divide-border overflow-y-auto">
          {row.entries.map((entry) => (
            <li key={entry.mandaysId} className="flex flex-col gap-0.5 py-2.5">
              {entry.projectId ? (
                <Link
                  to={`/projects/${entry.projectId}`}
                  className="self-start rounded-xs text-title-sm text-brand focus-ring hover:underline"
                >
                  {entry.projectName}
                </Link>
              ) : (
                <span className="text-title-sm text-ink">{entry.projectName}</span>
              )}
              <span className="text-body-sm text-ink-secondary tabular-nums">
                {[
                  entry.asset,
                  `${fmtDate(entry.startDate)} – ${fmtDate(entry.endDate)}`,
                  `${entry.allocatedMandays} MD`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </DialogContent>
  );
}
