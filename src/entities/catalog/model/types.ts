import { catalogSchema, type CatalogVulna, type NvdOption, type NvdResult } from "@/shared/api/schemas";

export { catalogSchema };
export type { CatalogVulna, NvdOption, NvdResult };

export type CatalogStatus = "approved" | "pending" | "rejected";

export type CatalogInput = {
  title: string;
  description?: string;
  severity: string;
  cvss_score?: number;
  /** Vektor v3.x: BE menghitung skornya. Vektor v4.0: `cvss_score` wajib ikut. */
  cvss_vector?: string;
  cve_id?: string;
  /** Diisi hanya bila vektor (dan skor v4.0) masih sama persis dengan penilaian yang dipilih dari NVD. */
  cvss_source?: string;
  /** BE mempertahankan isinya bila tidak dikirim; [] berarti semua tipe. */
  asset_types?: string[];
  remediation_recommendation?: string;
};
