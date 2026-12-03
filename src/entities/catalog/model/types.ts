import { catalogSchema, type CatalogVulna } from "@/shared/api/schemas";

export { catalogSchema };
export type { CatalogVulna };

export type CatalogStatus = "approved" | "pending" | "rejected";

export type CatalogInput = {
  title: string;
  description?: string;
  severity: string;
  cvss_score?: number;
  /** Vektor v3.x: BE menghitung skornya. Vektor v4.0: `cvss_score` wajib ikut. */
  cvss_vector?: string;
  remediation_recommendation?: string;
};
