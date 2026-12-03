import { resolveCvss } from "@/shared/lib/cvss";
import type { CatalogInput, CatalogVulna } from "./types";

type CvssPayload = Pick<CatalogInput, "cvss_vector" | "cvss_score">;

/**
 * Katalog disimpan sebagai penggantian penuh, jadi yang dikirim selalu keadaan CVSS lengkap. Nama field skornya
 * `cvss_score` (angka), bukan `cvss_base_score` seperti temuan. Vektor v3.x: BE menghitung skornya; v4.0: skor ikut.
 */
export function toCatalogCvssPayload(values: { cvss_vector: string; cvss_base_score: string }): CvssPayload {
  const r = resolveCvss(values.cvss_vector, values.cvss_base_score);
  switch (r.kind) {
    case "manual":
      return { cvss_score: r.score };
    case "v3":
      return { cvss_vector: r.vector };
    case "v4":
      return { cvss_vector: r.vector, cvss_score: r.score };
    default:
      return {};
  }
}

/** Isian CVSS form temuan dari entri katalog yang dipilih. */
export function catalogCvssFormValues(c: Pick<CatalogVulna, "cvss_score" | "cvss_vector">): { cvss_vector: string; cvss_base_score: string } {
  return { cvss_vector: c.cvss_vector ?? "", cvss_base_score: c.cvss_score != null ? String(c.cvss_score) : "" };
}
