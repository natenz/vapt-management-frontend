/**
 * Kalender tim berbentuk Gantt (SVAR, sama dengan timeline Resource dan Proyek): satu baris per
 * pentester, batangnya berwarna menurut proyek (proyek yang sama, warna yang sama), akhir pekan dan
 * hari libur diarsir. Hover nama atau batang menampilkan proyek orang itu beserta warnanya; klik
 * membuka daftar lengkapnya.
 */
import { Gantt, Willow } from "@svar-ui/react-gantt";
import type { IApi, IColumnConfig, ITask } from "@svar-ui/react-gantt";
import { isWeekend, max, startOfDay, subDays } from "date-fns";
import { CalendarCheck, CalendarOff } from "lucide-react";
import { createContext, useContext, useMemo, useRef, useState } from "react";
import type { ComponentProps, MouseEvent, PointerEvent, ReactNode, UIEvent } from "react";
import { Link } from "react-router";
import type { TeamCalendar as CalendarData } from "@/entities/calendar";
import type { ScheduleRangeValue } from "@/features/schedule-range";
import { cn } from "@/shared/lib/cn";
import { formatDateRangeLabel } from "@/shared/lib/date-range";
import { fmtDate } from "@/shared/lib/format";
import type { PersonSortKey } from "@/shared/lib/person-sort";
import { plural } from "@/shared/lib/plural";
import { HIDDEN_PROJECT_COLOR, projectColor } from "@/shared/lib/project-color";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  GanttTooltip,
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
  type CalendarEntry,
  type CalendarFilters,
  type CalendarLeaveBar,
  type PersonRow,
} from "../model/person-rows";

const CELL_HEIGHT = 44;
const SCALE_HEIGHT = 32;
/** Sel hari lebih rapat dari timeline lain supaya satu bulan muat di layar lebar. */
const DAY_CELL_WIDTH = 28;
/** Ruang untuk scrollbar horizontal dan garis tepi agar baris terakhir tidak tertutup. */
const CHART_PADDING = 28;
/** Kartu hover tidak bisa di-scroll, jadi daftar proyeknya dipotong dan sisanya ada di daftar lengkap (klik). */
const CARD_MAX_PROJECTS = 6;

const colorOf = (entry: Pick<CalendarEntry, "projectId">) =>
  (entry.projectId ? projectColor(entry.projectId) : HIDDEN_PROJECT_COLOR).solid;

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
  sort?: PersonSortKey;
}

export function TeamCalendar({ data, isLoading, schedule, onScheduleChange, filters, sort }: TeamCalendarProps) {
  const colorScheme = useColorScheme();
  const isWide = useMediaQuery("(min-width: 768px)");
  const apiRef = useRef<IApi | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const { granularity, range } = schedule;
  const rows = useMemo(
    () => buildPersonRows(data, range, { splitDays: granularity === "day", filters, sort }),
    [data, range, granularity, filters, sort],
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
  const rangeLabel = formatDateRangeLabel(range);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Legend rows={rows} />
        <Button type="button" variant="quiet" onClick={handleToday}>
          <CalendarCheck aria-hidden />
          Today
        </Button>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-md border border-border bg-surface">
          <EmptyState
            icon={<CalendarOff />}
            title="No matching schedule"
            description="Change the filter or pick another date range."
          />
        </div>
      ) : (
        <CalendarContext.Provider value={barContext}>
          <PersonHover
            rows={barContext.rows}
            rangeLabel={rangeLabel}
            data-slot="team-calendar-chart"
            role="region"
            aria-label="Team schedule"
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
          </PersonHover>
        </CalendarContext.Provider>
      )}

      {holidays.length > 0 ? (
        <ul aria-label="Holidays in this range" className="flex flex-wrap gap-2 text-caption text-ink-muted">
          {holidays.map((h) => (
            <li key={h.holiday_id} className="rounded-xs bg-error/12 px-2 py-0.5">
              {fmtDate(h.date)} · {h.name}
            </li>
          ))}
        </ul>
      ) : null}

      {/* Di luar kontainer chart agar klik di dalam dialog tidak diteruskan ke handler chart. */}
      <Dialog open={Boolean(openRow)} onOpenChange={(open) => (open ? undefined : setOpenId(null))}>
        {openRow ? <PersonProjects row={openRow} rangeLabel={rangeLabel} /> : null}
      </Dialog>
    </div>
  );
}

/* ---------- Hover ---------- */

/**
 * Kontainer chart yang menampilkan kartu proyek saat nama atau batang seseorang di-hover. State hover
 * ada di sini, dan chart-nya masuk lewat `children`, jadi gerak kursor tidak menggambar ulang Gantt.
 */
function PersonHover({
  rows,
  rangeLabel,
  children,
  ...div
}: ComponentProps<"div"> & { rows: ReadonlyMap<string, PersonRow>; rangeLabel: string; children: ReactNode }) {
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-person]")?.dataset.person;
    setHover(id ? { id, x: event.clientX, y: event.clientY } : null);
  };
  const row = hover ? rows.get(hover.id) : undefined;

  return (
    <div {...div} onPointerMove={handleMove} onPointerLeave={() => setHover(null)}>
      {children}
      {hover && row ? <PersonCard row={row} rangeLabel={rangeLabel} x={hover.x} y={hover.y} /> : null}
    </div>
  );
}

function PersonCard({ row, rangeLabel, x, y }: { row: PersonRow; rangeLabel: string; x: number; y: number }) {
  const projects = groupByProject(row.entries);
  const shown = projects.slice(0, CARD_MAX_PROJECTS);
  const more = projects.length - shown.length;
  return (
    <GanttTooltip x={x} y={y} data-slot="person-hover-card">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-ink">{row.name}</span>
          <span className="text-[11px] text-ink-muted">Assignments {rangeLabel}</span>
        </div>
        {projects.length === 0 && row.leaves.length === 0 ? (
          <p className="text-[11px] text-ink-muted">No assignments in this range.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {shown.map((project) => (
              <li key={project.key} className="flex gap-2 border-t border-border pt-1.5">
                <Swatch entry={project} className="mt-0.5" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-xs font-medium text-ink">{project.projectName}</span>
                  {/* Satu baris per asset yang dikerjakan di proyek itu. */}
                  {project.entries.map((entry) => (
                    <span key={entry.mandaysId} className="text-[11px] text-ink-muted tabular-nums">
                      {entryDetail(entry)}
                    </span>
                  ))}
                </span>
              </li>
            ))}
            {row.leaves.map((leave) => (
              <li key={`leave:${leave.id}`} className="flex gap-2 border-t border-border pt-1.5">
                <LeaveSwatch className="mt-0.5" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs font-medium text-ink">Leave</span>
                  <span className="text-[11px] text-ink-muted tabular-nums">{leaveDetail(leave)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {more > 0 ? <p className="text-[11px] text-ink-muted">+{more} more. Click the name to see all.</p> : null}
      </div>
    </GanttTooltip>
  );
}

/** Penugasan dikelompokkan per proyek, urutannya mengikuti penugasan yang paling awal. */
function groupByProject(entries: readonly CalendarEntry[]) {
  const groups = new Map<string, { key: string; projectId?: number; projectName: string; entries: CalendarEntry[] }>();
  for (const entry of entries) {
    const key = String(entry.projectId ?? "hidden");
    const group = groups.get(key) ?? {
      key,
      ...(entry.projectId === undefined ? {} : { projectId: entry.projectId }),
      projectName: entry.projectName,
      entries: [],
    };
    group.entries.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const entryDetail = (entry: CalendarEntry) =>
  [entry.asset, `${fmtDate(entry.startDate)} – ${fmtDate(entry.endDate)}`, `${entry.allocatedMandays} MD`]
    .filter(Boolean)
    .join(" · ");

const leaveDetail = (leave: CalendarLeaveBar) =>
  [leave.startDate === leave.endDate ? fmtDate(leave.startDate) : `${fmtDate(leave.startDate)} – ${fmtDate(leave.endDate)}`, leave.reason]
    .filter(Boolean)
    .join(" · ");

function LeaveSwatch({ className }: { className?: string }) {
  return (
    <span
      data-slot="leave-swatch"
      aria-hidden
      className={cn("vapt-leave-hatch size-3 shrink-0 rounded-xs border border-dashed border-border-strong", className)}
    />
  );
}

function Swatch({ entry, className }: { entry: Pick<CalendarEntry, "projectId">; className?: string }) {
  return (
    <span data-slot="legend-swatch" aria-hidden className={cn("size-3 shrink-0 rounded-xs", colorOf(entry), className)} />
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
      <span className="flex min-w-0 flex-col items-start">
        <span className="max-w-full truncate text-xs font-medium text-ink">{row.name}</span>
        {row.periods ? (
          <span className="max-w-full truncate text-[11px] text-ink-muted tabular-nums">{row.periods}</span>
        ) : (
          <span className="rounded-xs bg-success-bg px-1.5 text-[10px] text-success">Free</span>
        )}
      </span>
      {/* Jumlah proyek, supaya urutan "Most projects" bisa dibaca. */}
      <span className="ml-auto shrink-0 rounded-full bg-surface-subtle px-1.5 text-[10px] text-ink-muted tabular-nums">
        <span className="sr-only">{plural(row.projectCount, "project")}</span>
        <span aria-hidden>{row.projectCount}</span>
      </span>
    </button>
  );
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
          <span className="font-medium">{row.name}</span>
          <span className="text-ink-muted"> · {row.periods || "Free"}</span>
        </button>
      ) : null}
      <div className={cn("absolute inset-x-0", showNames ? "bottom-0 h-4" : "inset-y-0.5")}>
        {row.bars.flatMap((bar) =>
          bar.segments.map((segment) => (
            <span
              key={`${bar.projectId ?? "hidden"}:${segment.startsAt}`}
              data-slot="calendar-segment"
              data-person={row.id}
              data-project={bar.projectId ?? "hidden"}
              data-start={segment.startsAt}
              data-end={segment.endsAt}
              data-lane={bar.lane}
              data-lanes={bar.lanes}
              className={cn("absolute cursor-pointer rounded-sm", colorOf(bar), bar.lanes > 1 && "my-px")}
              style={{
                left: `${segment.left}%`,
                width: `${segment.width}%`,
                top: `${(bar.lane / bar.lanes) * 100}%`,
                height: `${100 / bar.lanes}%`,
              }}
            />
          )),
        )}
        {/* Cuti digambar sesudah batang proyek, jadi hari cutinya tampil abu-abu walau ada penugasan. */}
        {row.leaves.flatMap((leave) =>
          leave.segments.map((segment) => (
            <span
              key={`leave:${leave.id}:${segment.startsAt}`}
              data-slot="leave-segment"
              data-person={row.id}
              data-start={segment.startsAt}
              data-end={segment.endsAt}
              className="vapt-leave-hatch absolute inset-y-0 cursor-pointer rounded-sm border border-dashed border-border-strong"
              style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
            />
          )),
        )}
      </div>
    </div>
  );
}

/* ---------- Keterangan dan daftar proyek ---------- */

/** Keterangan warna: hari libur dan akhir pekan, lalu proyek yang sedang tampil. */
function Legend({ rows }: { rows: readonly PersonRow[] }) {
  const projects = new Map<number, string>();
  let hidden = false;
  for (const row of rows) {
    for (const entry of row.entries) {
      if (entry.projectId) projects.set(entry.projectId, entry.projectName);
      else hidden = true;
    }
  }
  const named = [...projects].sort((a, b) => a[1].localeCompare(b[1]));
  const hasLeave = rows.some((row) => row.leaves.length > 0);

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-ink-muted">
      <p className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-xs border border-error-border bg-error/12" aria-hidden />
        Holiday / weekend
      </p>
      {hasLeave ? (
        <p className="flex items-center gap-1.5">
          <LeaveSwatch />
          Leave
        </p>
      ) : null}
      {named.length > 0 || hidden ? (
        <ul aria-label="Projects in this range" className="flex min-w-0 flex-wrap gap-x-4 gap-y-1.5">
          {named.map(([id, name]) => (
            <li key={id} className="flex items-center gap-1.5">
              <Swatch entry={{ projectId: id }} />
              {name}
            </li>
          ))}
          {hidden ? (
            <li className="flex items-center gap-1.5">
              <Swatch entry={{}} />
              Another project
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function PersonProjects({ row, rangeLabel }: { row: PersonRow; rangeLabel: string }) {
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{row.name}</DialogTitle>
        <DialogDescription>Assignments {rangeLabel}</DialogDescription>
      </DialogHeader>
      {row.entries.length === 0 && row.leaves.length === 0 ? (
        <p className="mt-4 text-body-sm text-ink-muted">No assignments in this range.</p>
      ) : (
        <ul className="mt-4 flex max-h-[50vh] flex-col divide-y divide-border overflow-y-auto">
          {row.entries.map((entry) => (
            <li key={entry.mandaysId} className="flex gap-2.5 py-2.5">
              <Swatch entry={entry} className="mt-1.5" />
              <div className="flex min-w-0 flex-col gap-0.5">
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
                <span className="text-body-sm text-ink-secondary tabular-nums">{entryDetail(entry)}</span>
              </div>
            </li>
          ))}
          {row.leaves.map((leave) => (
            <li key={`leave:${leave.id}`} className="flex gap-2.5 py-2.5">
              <LeaveSwatch className="mt-1.5" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-title-sm text-ink">Leave</span>
                <span className="text-body-sm text-ink-secondary tabular-nums">{leaveDetail(leave)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </DialogContent>
  );
}
