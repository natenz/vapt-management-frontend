import { z } from "zod";
import { apiRequest } from "@/shared/api";
import {
  calendarSchema,
  holidayCreatedSchema,
  holidaySchema,
  leaveCreatedSchema,
  leaveSchema,
  scheduleCheckSchema,
  type CalendarQuery,
  type ScheduleCheckQuery,
} from "../model/types";

/** Jadwal tim: penugasan, hari libur, dan hari kerja per pentester (maksimal 366 hari). */
export const getCalendar = async (q: CalendarQuery) =>
  (await apiRequest("/calendar", { method: "GET", query: q }, calendarSchema)).data;

/** Peringatan bentrok sebelum asset planner menyimpan penugasan. */
export const checkSchedule = async (q: ScheduleCheckQuery) =>
  (await apiRequest("/calendar/check", { method: "GET", query: q }, scheduleCheckSchema)).data;

export const listHolidays = async (year?: number) =>
  (await apiRequest("/holidays", { method: "GET", query: { year } }, z.array(holidaySchema))).data;

export const createHoliday = async (body: { date: string; name: string }) =>
  (await apiRequest("/holidays", { method: "POST", body }, holidayCreatedSchema)).data;

export const deleteHoliday = async (id: number) =>
  (await apiRequest(`/holidays/${id}`, { method: "DELETE" }, z.unknown())).data;

/** Cuti dalam rentang (maksimal 366 hari). Pentester dan writer hanya menerima cutinya sendiri. */
export const listLeaves = async (q: { from: string; to: string; user_id?: number }) =>
  (await apiRequest("/leaves", { method: "GET", query: q }, z.array(leaveSchema))).data;

/** `sys_user_id` dikosongkan untuk cuti sendiri; hanya yang berhak mengelola cuti semua orang boleh mengisinya. */
export const createLeave = async (body: { sys_user_id?: number; start_date: string; end_date: string; reason: string }) =>
  (await apiRequest("/leaves", { method: "POST", body }, leaveCreatedSchema)).data;

export const deleteLeave = async (id: number) =>
  (await apiRequest(`/leaves/${id}`, { method: "DELETE" }, z.unknown())).data;
