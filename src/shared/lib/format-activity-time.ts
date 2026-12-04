import { plural } from "@/shared/lib/plural";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/** Waktu di feed aktivitas: "Today, 09:12", "Yesterday, 14:30", "28 Sep", "28 Sept 2025". */
export function formatActivityTime(value: string, now: Date = new Date()) {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (at.toDateString() === now.toDateString()) return `Today, ${clock.format(at)}`;
  if (at.toDateString() === yesterday.toDateString()) return `Yesterday, ${clock.format(at)}`;
  return at.getFullYear() === now.getFullYear() ? dayMonth.format(at) : fullDate.format(at);
}

/** Lama sejak suatu waktu dalam hari: "today", "1 day", "4 days". */
export function formatDaysSince(days: number) {
  return days <= 0 ? "today" : plural(days, "day");
}
