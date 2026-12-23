import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Finding } from "@/entities/finding";
import type { ReportComment, ReportFormData, ReportPart } from "@/entities/report";
import { DETAILS, findingPart, OBJECTIVE, PROJECT_SUMMARY } from "./parts";

/** Mengganti yang sama, atau menambahkannya di akhir. */
const put = <T,>(list: T[], saved: T, same: (a: T) => boolean) => (list.some(same) ? list.map((a) => (same(a) ? saved : a)) : [...list, saved]);

/** Hasil simpanan langsung dipakai daftar isi, preview, dan komentar, tanpa mengambil ulang semuanya. */
export function useReportCache(projectId: number) {
  const client = useQueryClient();
  return useMemo(() => {
    const write = <T,>(key: string, update: (now: T | undefined) => T | undefined) => {
      // Jawaban yang diminta sebelum simpanan ini sudah basi.
      void client.cancelQueries({ queryKey: [key, projectId] });
      client.setQueryData<T>([key, projectId], update);
    };
    /** Sama seperti di server: bagian yang selesai dibuka lagi kalau isinya berubah. */
    const reopen = (name: string) =>
      write<ReportPart[]>("report-parts", (now) => now?.map((p) => (p.part === name && p.status === "finished" ? { ...p, status: "in_progress" } : p)));
    return {
      part: (saved: ReportPart) => {
        write<ReportPart[]>("report-parts", (now = []) => put(now, saved, (p) => p.part === saved.part));
        if (saved.part === OBJECTIVE) reopen(PROJECT_SUMMARY);
      },
      form: (saved: ReportFormData) => {
        write<ReportFormData>("report-form", () => saved);
        reopen(DETAILS);
      },
      finding: (saved: Finding) => {
        write<Finding[]>("findings", (now = []) => put(now, saved, (f) => f.vulna_id === saved.vulna_id));
        reopen(findingPart(saved.vulna_id));
      },
      comment: (saved: ReportComment) => {
        const queryKey = ["report-comments", projectId];
        // Daftarnya gagal dimuat: yang ini saja akan terlihat seperti tidak ada komentar lain.
        if (client.getQueryData(queryKey) === undefined) void client.invalidateQueries({ queryKey });
        else write<ReportComment[]>("report-comments", (now = []) => put(now, saved, (c) => c.comment_id === saved.comment_id));
      },
    };
  }, [client, projectId]);
}
export type ReportCache = ReturnType<typeof useReportCache>;
