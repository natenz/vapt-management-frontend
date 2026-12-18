/**
 * Baris Gantt kalender tim: satu baris per pentester. Tiap penugasan punya batangnya sendiri supaya
 * bisa diwarnai menurut proyeknya; hari kerja orang itu terbaca dari batang-batang tersebut, dan
 * daftar proyeknya tampil saat orangnya di-hover atau diklik.
 */
import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  isWeekend,
  startOfDay,
  startOfMonth,
} from "date-fns";
import { enGB as dateLocale } from "date-fns/locale";
import type { TeamCalendar } from "@/entities/calendar";
import type { ScheduleRangeValue } from "@/features/schedule-range";
import { parseDateOnly, type DateRange } from "@/shared/lib/date-range";
import { DEFAULT_PERSON_SORT, sortPeople, type PersonSortKey } from "@/shared/lib/person-sort";

export interface CalendarFilters {
  /** Kosong = semua pentester. */
  personIds: number[];
  /** Kosong = semua proyek. */
  projectIds: number[];
}

export const NO_CALENDAR_FILTERS: CalendarFilters = { personIds: [], projectIds: [] };

export interface CalendarSegment {
  startsAt: string;
  endsAt: string;
  /** Posisi dan lebar dalam persen rentang tampilan. */
  left: number;
  width: number;
}

export interface CalendarEntry {
  mandaysId: number;
  /** Kosong untuk proyek PM lain (disamarkan BE). */
  projectId?: number;
  projectName: string;
  asset: string;
  /** Tanggal asli penugasan (YYYY-MM-DD), tidak terpotong rentang tampilan. */
  startDate: string;
  endDate: string;
  allocatedMandays: number;
  /** Potongan batang penugasan ini; putus di hari nonkerja pada skala harian. */
  segments: CalendarSegment[];
  /** Jalur batang: penugasan yang tanggalnya bertumpang tindih dibagi tinggi barisnya. */
  lane: number;
  lanes: number;
}

export interface PersonRow {
  id: string;
  personId: number;
  name: string;
  /** Dari kapan sampai kapan dia bekerja, mis. "2–12 Nov, 23–25 Nov"; kosong bila tidak ada penugasan. */
  periods: string;
  /** Proyek berbeda di rentang tampilan; proyek PM lain yang disamarkan dihitung satu per penugasan. */
  projectCount: number;
  /** Hari kerja yang terisi di rentang tampilan (tanpa akhir pekan dan libur, tidak dobel). */
  bookedDays: number;
  entries: CalendarEntry[];
}

const MASKED_LABEL = "Another project";

/** Tampilan awal: bulan berjalan per hari, seperti membuka kalender. */
export function currentMonthSchedule(today: Date = new Date()): ScheduleRangeValue {
  return { granularity: "day", range: { start: startOfMonth(today), end: startOfDay(endOfMonth(today)) } };
}

export const toIsoDate = (date: Date) => format(date, "yyyy-MM-dd");

interface Booked {
  start: Date;
  end: Date;
}

const shortDate = (date: Date) => format(date, "d MMM", { locale: dateLocale });

function periodLabel(start: Date, end: Date): string {
  if (isSameDay(start, end)) return shortDate(start);
  return isSameMonth(start, end) ? `${start.getDate()}–${shortDate(end)}` : `${shortDate(start)} – ${shortDate(end)}`;
}

/** Rentang kerja digabung bila di antaranya tidak ada hari kerja yang kosong. */
function workPeriods(booked: readonly Booked[], isOff: (day: Date) => boolean): string {
  const merged: { start: Date; end: Date }[] = [];
  for (const { start, end } of [...booked].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const last = merged[merged.length - 1];
    let joined = Boolean(last);
    for (let day = last ? addDays(last.end, 1) : start; joined && day < start; day = addDays(day, 1)) joined = isOff(day);
    if (!last || !joined) merged.push({ start, end });
    else if (end > last.end) last.end = end;
  }
  return merged.map((p) => periodLabel(p.start, p.end)).join(", ");
}

/** Membagi jalur: tiap penugasan masuk jalur pertama yang sudah selesai sebelum penugasan itu mulai. */
function assignLanes(entries: readonly Pick<CalendarEntry, "startDate" | "endDate">[]): { lane: number; lanes: number }[] {
  const laneEnds: string[] = [];
  const lanes = entries.map((entry) => {
    let lane = laneEnds.findIndex((end) => end < entry.startDate);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = entry.endDate;
    return lane;
  });
  return lanes.map((lane) => ({ lane, lanes: laneEnds.length }));
}

export function buildPersonRows(
  data: TeamCalendar | undefined,
  range: DateRange,
  {
    splitDays,
    filters = NO_CALENDAR_FILTERS,
    sort = DEFAULT_PERSON_SORT,
  }: { splitDays: boolean; filters?: CalendarFilters; sort?: PersonSortKey },
): PersonRow[] {
  const first = startOfDay(range.start);
  const total = differenceInCalendarDays(startOfDay(range.end), first) + 1;
  const holidays = new Set((data?.holidays ?? []).map((h) => h.date.slice(0, 10)));
  const isOff = (day: Date) => isWeekend(day) || holidays.has(toIsoDate(day));
  const dayAt = (index: number) => addDays(first, index);
  const people = new Set(filters.personIds);
  const projects = new Set(filters.projectIds);

  /** Hari berurutan digabung jadi satu potongan batang; hari nonkerja memutusnya bila diminta. */
  const toSegments = (assigned: ReadonlySet<number>, skipOff: boolean) => {
    const segments: CalendarSegment[] = [];
    let from: number | null = null;
    for (let index = 0; index <= total; index++) {
      const drawn = assigned.has(index) && !(skipOff && isOff(dayAt(index)));
      if (drawn && from === null) from = index;
      if (!drawn && from !== null) {
        segments.push({
          startsAt: toIsoDate(dayAt(from)),
          endsAt: toIsoDate(dayAt(index - 1)),
          left: (from / total) * 100,
          width: ((index - from) / total) * 100,
        });
        from = null;
      }
    }
    return segments;
  };

  const rows = (data?.people ?? []).flatMap<PersonRow>((person) => {
    if (people.size > 0 && !people.has(person.sys_user_id)) return [];
    const shown: Booked[] = [];
    const drawn: Omit<CalendarEntry, "lane" | "lanes">[] = [];
    const assigned = new Set<number>();
    const projectKeys = new Set<string>();

    for (const booking of person.bookings) {
      // Proyek PM lain yang disamarkan tidak punya id yang bisa dicocokkan.
      if (projects.size > 0 && (booking.masked || !projects.has(booking.project_id))) continue;
      const start = parseDateOnly(booking.start_date);
      const end = parseDateOnly(booking.end_date);
      if (!start || !end || end < start) continue;
      const from = Math.max(0, differenceInCalendarDays(start, first));
      const to = Math.min(total - 1, differenceInCalendarDays(end, first));
      if (from > to) continue;

      const own = new Set<number>();
      for (let index = from; index <= to; index++) {
        own.add(index);
        assigned.add(index);
      }
      shown.push({ start, end });
      projectKeys.add(booking.masked ? `masked:${booking.mandays_id}` : `project:${booking.project_id}`);
      const working = toSegments(own, splitDays);
      drawn.push({
        mandaysId: booking.mandays_id,
        ...(booking.masked ? {} : { projectId: booking.project_id }),
        projectName: booking.masked ? MASKED_LABEL : booking.project_name,
        asset: booking.asset_name,
        startDate: booking.start_date.slice(0, 10),
        endDate: booking.end_date.slice(0, 10),
        allocatedMandays: booking.allocated_mandays,
        // Penugasan yang seluruhnya jatuh di hari nonkerja tetap digambar.
        segments: working.length > 0 ? working : toSegments(own, false),
      });
    }
    if (projects.size > 0 && drawn.length === 0) return [];

    drawn.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
    const lanes = assignLanes(drawn);
    let bookedDays = 0;
    for (const index of assigned) if (!isOff(dayAt(index))) bookedDays++;

    return [
      {
        id: `user:${person.sys_user_id}`,
        personId: person.sys_user_id,
        name: person.name,
        periods: workPeriods(shown, isOff),
        projectCount: projectKeys.size,
        bookedDays,
        entries: drawn.map((entry, i) => ({ ...entry, ...lanes[i]! })),
      },
    ];
  });

  return sortPeople(rows, sort, (row) => ({ name: row.name, projects: row.projectCount, load: row.bookedDays }));
}
