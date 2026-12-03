import { cvssRating } from "@/shared/lib/cvss";
import type { Finding } from "./types";

/**
 * Satu baris CVSS untuk daftar temuan dan report: "CVSS 8.1 (High)". Skor terstruktur diutamakan; temuan lama yang
 * skornya tidak terbaca dari teksnya menampilkan teks lamanya apa adanya. `null` bila tidak ada CVSS sama sekali.
 */
export function cvssSummary(f: Pick<Finding, "cvss_base_score" | "cvss_rating" | "cvss_score">): string | null {
  if (f.cvss_base_score != null) return `CVSS ${f.cvss_base_score.toFixed(1)} (${f.cvss_rating ?? cvssRating(f.cvss_base_score)})`;
  const legacy = f.cvss_score?.trim();
  return legacy ? `CVSS ${legacy}` : null;
}
