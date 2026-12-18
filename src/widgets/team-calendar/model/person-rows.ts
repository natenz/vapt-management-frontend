/**
 * Baris Gantt kalender tim: satu baris per pentester dengan satu batang per proyek (asset-asset satu
 * proyek digabung), diwarnai menurut proyeknya. Dua proyek yang berjalan bersamaan dibagi tinggi
 * barisnya. Rincian proyek dan asset ada di `entries`, yang tampil saat orangnya di-hover atau diklik.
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

/** Satu penugasan (satu asset di satu proyek), untuk kartu hover dan daftar lengkap. */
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
}

/** Satu batang di baris orang: semua penugasan satu proyek digabung. */
export interface CalendarBar {
  /** Kosong untuk proyek PM lain: semua penugasan yang disamarkan digabung jadi satu batang abu-abu. */
  projectId?: number;
  projectName: string;
  /** Potongan batang; putus di hari nonkerja pada skala harian. */
  segments: CalendarSegment[];
  /** Jalur batang: proyek yang berjalan bersamaan dibagi tinggi barisnya. */
  lane: number;
  lanes: number;
}

/** Cuti seseorang di rentang tampilan; digambar sebagai blok arsir di bawah batang proyek. */
export interface CalendarLeaveBar {
  id: number;
  /** Tanggal asli cuti (YYYY-MM-DD), tidak terpotong rentang tampilan. */
  startDate: string;
  endDate: string;
  /** Kosong bila yang melihat bukan pemilik cuti dan bukan yang mengelola cuti semua orang. */
  reason: string;
  segments: CalendarSegment[];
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
  bars: CalendarBar[];
  leaves: CalendarLeaveBar[];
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
    const entries: CalendarEntry[] = [];
    const assigned = new Set<number>();
    /** Hari tiap proyek; semua proyek PM lain yang disamarkan masuk satu kelompok. */
    const groups = new Map<string, { projectId?: number; projectName: string; days: Set<number> }>();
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

      const key = booking.masked ? "hidden" : `project:${booking.project_id}`;
      const group = groups.get(key) ?? {
        ...(booking.masked ? {} : { projectId: booking.project_id }),
        projectName: booking.masked ? MASKED_LABEL : booking.project_name,
        days: new Set<number>(),
      };
      for (let index = from; index <= to; index++) {
        group.days.add(index);
        assigned.add(index);
      }
      groups.set(key, group);
      shown.push({ start, end });
      projectKeys.add(booking.masked ? `masked:${booking.mandays_id}` : key);
      entries.push({
        mandaysId: booking.mandays_id,
        ...(booking.masked ? {} : { projectId: booking.project_id }),
        projectName: group.projectName,
        asset: booking.asset_name,
        startDate: booking.start_date.slice(0, 10),
        endDate: booking.end_date.slice(0, 10),
        allocatedMandays: booking.allocated_mandays,
      });
    }
    if (projects.size > 0 && entries.length === 0) return [];

    entries.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));

    // Satu batang per proyek, urut dari yang mulai paling awal; jalur dibagi bila harinya bertumpang
    // tindih. Yang dibandingkan hari yang benar-benar digambar, jadi pertemuan di akhir pekan tidak dihitung.
    const laneDays: Set<number>[] = [];
    const bars = [...groups.values()]
      .map((group) => {
        // Penugasan yang seluruhnya jatuh di hari nonkerja tetap digambar.
        const working = toSegments(group.days, splitDays);
        const segments = working.length > 0 ? working : toSegments(group.days, false);
        const drawn = [...group.days].filter((i) => !splitDays || !isOff(dayAt(i)));
        return { group, segments, drawn: drawn.length > 0 ? drawn : [...group.days], first: Math.min(...group.days) };
      })
      .sort((a, b) => a.first - b.first || a.group.projectName.localeCompare(b.group.projectName))
      .map<CalendarBar>(({ group, segments, drawn }) => {
        let lane = laneDays.findIndex((used) => !drawn.some((i) => used.has(i)));
        if (lane < 0) lane = laneDays.push(new Set()) - 1;
        for (const i of drawn) laneDays[lane]!.add(i);
        return {
          ...(group.projectId === undefined ? {} : { projectId: group.projectId }),
          projectName: group.projectName,
          segments,
          lane,
          lanes: 0,
        };
      })
      .map((bar) => ({ ...bar, lanes: laneDays.length }));

    let bookedDays = 0;
    for (const index of assigned) if (!isOff(dayAt(index))) bookedDays++;

    const leaves: CalendarLeaveBar[] = [];
    for (const leave of person.leaves ?? []) {
      const start = parseDateOnly(leave.start_date);
      const end = parseDateOnly(leave.end_date);
      if (!start || !end || end < start) continue;
      const from = Math.max(0, differenceInCalendarDays(start, first));
      const to = Math.min(total - 1, differenceInCalendarDays(end, first));
      if (from > to) continue;
      const days = new Set<number>();
      for (let index = from; index <= to; index++) days.add(index);
      const working = toSegments(days, splitDays);
      leaves.push({
        id: leave.leave_id,
        startDate: leave.start_date.slice(0, 10),
        endDate: leave.end_date.slice(0, 10),
        reason: leave.reason ?? "",
        segments: working.length > 0 ? working : toSegments(days, false),
      });
    }

    return [
      {
        id: `user:${person.sys_user_id}`,
        personId: person.sys_user_id,
        name: person.name,
        periods: workPeriods(shown, isOff),
        projectCount: projectKeys.size,
        bookedDays,
        entries,
        bars,
        leaves,
      },
    ];
  });

  return sortPeople(rows, sort, (row) => ({ name: row.name, projects: row.projectCount, load: row.bookedDays }));
}
