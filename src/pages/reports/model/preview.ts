import type { Finding } from "@/entities/finding";
import { downloadReportDocx, getReportPdf, type ReportPart } from "@/entities/report";
import { ApiError } from "@/shared/api";

/** PDF = halaman yang sama dengan file Word. DOCX = cadangan saat server tidak bisa membuat PDF. */
export type PreviewFile = { kind: "pdf" | "docx"; file: Blob };

type Content = { formRevision: number; parts: ReportPart[]; findings: Finding[]; findingId?: number };

/** Tanda isi report yang tersimpan; preview dibuat ulang hanya kalau ini berubah. Status bagian tidak tercetak. */
export function contentVersion({ formRevision, parts, findings, findingId }: Content): string {
  const shown = findingId === undefined ? findings : findings.filter((f) => f.vulna_id === findingId);
  return JSON.stringify([
    formRevision,
    findingId === undefined ? parts.filter((p) => p.text !== null).map((p) => [p.part, p.revision]) : [],
    shown.map((f) => [f.vulna_id, f.updated_at, (f.evidences ?? []).map((e) => [e.evidence_id, e.caption])]),
  ]);
}

/** Konverter PDF tidak terpasang, mati, atau terlalu lama (502 dan 504 dari nginx di depannya). */
const converterDown = (error: unknown) => error instanceof ApiError && [502, 503, 504].includes(error.status);

type Request = { projectId: number; assetId?: number; part?: string; signal: AbortSignal; simple: boolean };

export async function loadPreview({ projectId, simple, ...query }: Request): Promise<PreviewFile> {
  if (!simple) {
    try {
      return { kind: "pdf", file: await getReportPdf(projectId, query) };
    } catch (error) {
      if (!converterDown(error)) throw error;
    }
  }
  return { kind: "docx", file: await downloadReportDocx(projectId, query) };
}
