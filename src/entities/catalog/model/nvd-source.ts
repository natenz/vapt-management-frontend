import { fmtDate } from "@/shared/lib/format";
import type { CatalogVulna } from "./types";

const NVD_SOURCE = "nvd@nist.gov";

/**
 * NVD mengirim sumber penilaian apa adanya: miliknya sendiri, email CNA, atau UUID. "Primary" tidak selalu berarti
 * NVD, jadi nama yang ditampilkan diturunkan dari sumber ini.
 */
export function nvdSourceLabel(source: string): string {
  if (source === NVD_SOURCE) return "NVD";
  const at = source.indexOf("@");
  if (at >= 0) return source.slice(at + 1);
  return `Other source (${source.slice(0, 8)})`;
}

/** Keterangan asal CVSS entri katalog: "NVD, 4 Des 2026", "Manual", atau `null` bila belum ada skor. */
export function catalogCvssOrigin(c: Pick<CatalogVulna, "cvss_score" | "cvss_source" | "nvd_fetched_at">): string | null {
  if (c.cvss_score == null) return null;
  if (!c.cvss_source) return "Manual";
  const label = nvdSourceLabel(c.cvss_source);
  return c.nvd_fetched_at ? `${label}, ${fmtDate(c.nvd_fetched_at)}` : label;
}
