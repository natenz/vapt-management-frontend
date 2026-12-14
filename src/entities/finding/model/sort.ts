import { toSeverityKey } from "@/shared/lib/format";
import { severityRank } from "../ui/severity-badge";
import type { Finding } from "./types";

/** Paling parah dulu; di severity yang sama, skor CVSS tertinggi dulu. */
export function compareBySeverity(a: Finding, b: Finding): number {
  return (
    severityRank(toSeverityKey(a.severity)) - severityRank(toSeverityKey(b.severity)) ||
    (b.cvss_base_score ?? -1) - (a.cvss_base_score ?? -1) ||
    (a.finding_code ?? "").localeCompare(b.finding_code ?? "")
  );
}

/** Angka CVSS saja untuk kolom tabel; temuan lama menyimpan skornya di awal teks CVSS. */
export function cvssNumber(f: Finding): string {
  if (f.cvss_base_score != null) return f.cvss_base_score.toFixed(1);
  return f.cvss_score?.trim().match(/^\d{1,2}([.,]\d+)?/)?.[0] ?? "-";
}
