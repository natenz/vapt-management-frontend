import { catalogSchema, type CatalogImport, type CatalogVulna, type Cve, type CweDetail, type CweItem, type CweResult, type CweSync, type NvdOption, type NvdResult } from "@/shared/api/schemas";

export { catalogSchema };
export type { CatalogImport, CatalogVulna, Cve, CweDetail, CweItem, CweResult, CweSync, NvdOption, NvdResult };

export type CatalogStatus = "approved" | "pending" | "rejected";

export type CatalogInput = {
  title: string;
  description?: string;
  severity: string;
  cvss_score?: number;
  /** Bila ada vektor (3.x atau 4.0), BE yang menghitung skornya. */
  cvss_vector?: string;
  cve_id?: string;
  /** Diisi hanya bila vektor (dan skor v4.0) masih sama persis dengan penilaian yang dipilih dari NVD. */
  cvss_source?: string;
  /** BE mempertahankan isinya bila tidak dikirim; [] berarti semua tipe. */
  asset_types?: string[];
  remediation_recommendation?: string;
  /** BE mempertahankan isinya bila tidak dikirim; "" mengosongkan. */
  impact?: string;
  references?: string;
  cwe?: string;
  /** CVE terkait dari daftar CVE; [] mengosongkan, tidak dikirim berarti tetap. */
  cve_ids?: string[];
};
