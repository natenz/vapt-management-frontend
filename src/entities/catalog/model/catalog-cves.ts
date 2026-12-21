import type { CatalogVulna, Cve } from "./types";

/** Semua CVE satu entri: yang dikaitkan dari daftar, ditambah CVE asal CVSS bila belum ada di situ. */
export function catalogCves(entry: Pick<CatalogVulna, "cves" | "cve_id">): Pick<Cve, "cve_id" | "severity" | "cvss_score" | "description">[] {
  const linked = entry.cves ?? [];
  if (!entry.cve_id || linked.some((c) => c.cve_id === entry.cve_id)) return linked;
  return [{ cve_id: entry.cve_id }, ...linked];
}
