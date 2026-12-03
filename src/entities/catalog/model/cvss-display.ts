import { cvssRating } from "@/shared/lib/cvss";
import type { CatalogVulna } from "./types";

/** Satu baris CVSS entri katalog untuk kartu dan dialog review: "CVSS 9.8 (Critical)", atau `null` bila belum ada skor. */
export function catalogCvssSummary(c: Pick<CatalogVulna, "cvss_score" | "cvss_rating">): string | null {
  return c.cvss_score == null ? null : `CVSS ${c.cvss_score.toFixed(1)} (${c.cvss_rating ?? cvssRating(c.cvss_score)})`;
}
