import type { ReportComment } from "@/entities/report";

/** Jumlah komentar yang belum selesai di tiap bagian. */
export function openCounts(comments: ReportComment[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const c of comments) if (!c.resolved_at) counts.set(c.part, (counts.get(c.part) ?? 0) + 1);
  return counts;
}

/** Yang terbuka dulu, lalu yang selesai; masing-masing yang paling lama di atas. */
export const openFirst = (comments: ReportComment[]) => [...comments.filter((c) => !c.resolved_at), ...comments.filter((c) => c.resolved_at)];
