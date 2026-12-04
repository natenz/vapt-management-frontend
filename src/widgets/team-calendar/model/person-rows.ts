/**
 * Baris Gantt kalender tim: satu baris per pentester. Batang menunjukkan hari dia bekerja;
 * proyeknya baru ditampilkan saat orangnya diklik.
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

export interface CalendarFilters {
  /** 0 = semua. */
  personId: number;
  projectId: number;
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
}

export interface CalendarSegment {
  startsAt: string;
  endsAt: string;
  /** Posisi dan lebar dalam persen rentang tampilan. */
  left: number;
  width: number;
}

export interface PersonRow {
  id: string;
  personId: number;
  name: string;
  /** Urutan orang menurut id: dipakai memilih warnanya, jadi anggota baru tidak menggeser warna lama. */
  color: number;
  /** Dari kapan sampai kapan dia bekerja, mis. "2–12 Nov, 23–25 Nov"; kosong bila tidak ada penugasan. */
  periods: string;
  entries: CalendarEntry[];
  segments: CalendarSegment[];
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
  { splitDays, filters }: { splitDays: boolean; filters?: CalendarFilters },
): PersonRow[] {
  const first = startOfDay(range.start);
  const total = differenceInCalendarDays(startOfDay(range.end), first) + 1;
  const holidays = new Set((data?.holidays ?? []).map((h) => h.date.slice(0, 10)));
  const isOff = (day: Date) => isWeekend(day) || holidays.has(toIsoDate(day));
  const dayAt = (index: number) => addDays(first, index);

  /** Hari kerja berurutan digabung jadi satu potongan batang. */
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

  const ids = (data?.people ?? []).map((person) => person.sys_user_id).sort((a, b) => a - b);

  return (data?.people ?? []).flatMap<PersonRow>((person) => {
    if (filters?.personId && person.sys_user_id !== filters.personId) return [];
    const shown: Booked[] = [];
    const entries: CalendarEntry[] = [];
    const assigned = new Set<number>();

    for (const booking of person.bookings) {
      if (filters?.projectId && booking.project_id !== filters.projectId) continue;
      const start = parseDateOnly(booking.start_date);
      const end = parseDateOnly(booking.end_date);
      if (!start || !end || end < start) continue;
      const from = Math.max(0, differenceInCalendarDays(start, first));
      const to = Math.min(total - 1, differenceInCalendarDays(end, first));
      if (from > to) continue;

      for (let index = from; index <= to; index++) assigned.add(index);
      shown.push({ start, end });
      entries.push({
        mandaysId: booking.mandays_id,
        ...(booking.masked ? {} : { projectId: booking.project_id }),
        projectName: booking.masked ? MASKED_LABEL : booking.project_name,
        asset: booking.asset_name,
        startDate: booking.start_date.slice(0, 10),
        endDate: booking.end_date.slice(0, 10),
        allocatedMandays: booking.allocated_mandays,
      });
    }
    if (filters?.projectId && entries.length === 0) return [];

    const working = toSegments(assigned, splitDays);
    return [
      {
        id: `user:${person.sys_user_id}`,
        personId: person.sys_user_id,
        name: person.name,
        color: ids.indexOf(person.sys_user_id),
        periods: workPeriods(shown, isOff),
        entries: entries.sort(
          (a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate),
        ),
        // Penugasan yang seluruhnya jatuh di hari nonkerja tetap digambar.
        segments: working.length > 0 ? working : toSegments(assigned, false),
      },
    ];
  });
}
