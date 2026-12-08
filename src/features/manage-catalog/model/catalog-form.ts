import { z } from "zod";
import { catalogTypes, toCatalogCvssPayload, type CatalogInput, type CatalogVulna } from "@/entities/catalog";
import { SEVERITIES } from "@/entities/finding";
import { ASSET_TYPES } from "@/shared/lib/asset-type";
import { normalizeCvssInput, parseCvssVector, refineCvss } from "@/shared/lib/cvss";

const CVE_FORMAT = /^CVE-\d{4}-\d{4,7}$/;
export const CVE_FORMAT_MESSAGE = "Invalid CVE format (example: CVE-2021-44228).";

export const normalizeCveId = (input: string) => input.trim().toUpperCase();

export const CWE_FORMAT_MESSAGE = "Invalid CWE format (example: CWE-89).";
/** "cwe-89" atau "89" menjadi "CWE-89"; `null` bila bukan satu ID CWE. */
export function normalizeCweId(input: string): string | null {
  const match = /^(?:CWE-)?([1-9]\d{0,5})$/i.exec(input.trim());
  return match ? `CWE-${match[1]}` : null;
}
export const isCveId = (input: string) => CVE_FORMAT.test(normalizeCveId(input));

export const catalogFormSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(255),
    severity: z.enum(SEVERITIES, { message: "Select severity" }),
    // Kosong berarti entri berlaku untuk semua tipe asset.
    asset_types: z.array(z.enum(ASSET_TYPES)),
    cve_id: z.string().refine((v) => !v.trim() || isCveId(v), CVE_FORMAT_MESSAGE),
    // Vector (boleh ditempel) dan skor (hanya untuk v4.0 atau tanpa vector); aturannya di refineCvss.
    cvss_vector: z.string().max(2000, "CVSS vector can be at most 2000 characters"),
    cvss_base_score: z.string(),
    description: z.string().optional(),
    remediation_recommendation: z.string().optional(),
    impact: z.string().max(20000, "Impact can be at most 20000 characters").optional(),
    references: z.string().max(10000, "References can be at most 10000 characters").optional(),
    cwe: z.string().max(255, "CWE can be at most 255 characters").optional(),
  })
  .superRefine(refineCvss);

export type CatalogFormValues = z.infer<typeof catalogFormSchema>;
export type CatalogFormDraft = Omit<CatalogFormValues, "severity"> & { severity?: CatalogFormValues["severity"] };

/** Isian awal dialog: kosong untuk entri baru, atau diambil dari entri yang diedit. */
export function catalogFormDefaults(entry?: CatalogVulna): CatalogFormDraft {
  const vector = entry?.cvss_vector ?? "";
  const parsed = vector ? parseCvssVector(normalizeCvssInput(vector)) : null;
  // Skor vector v3.x hitungan BE, bukan ketikan: kalau ikut diisi, ia tertinggal jadi skor manual saat vector dihapus.
  const computed = Boolean(parsed?.ok && parsed.value.version !== "4.0");
  const score = entry?.cvss_score;
  return {
    title: entry?.title ?? "",
    severity: SEVERITIES.find((s) => s.toLowerCase() === entry?.severity.toLowerCase()),
    asset_types: catalogTypes(entry ?? {}),
    cve_id: entry?.cve_id ?? "",
    cvss_vector: vector,
    cvss_base_score: computed || score == null ? "" : String(Math.round(score * 10) / 10),
    description: entry?.description ?? "",
    remediation_recommendation: entry?.remediation_recommendation ?? "",
    impact: entry?.impact ?? "",
    references: entry?.references ?? "",
    cwe: entry?.cwe ?? "",
  };
}

/** Badan POST/PUT. PUT mengganti seluruh entri, jadi semua isian selalu dikirim. */
export function toCatalogInput(values: CatalogFormValues, source: string | null): CatalogInput {
  const { title, severity, asset_types, description, remediation_recommendation, impact, references, cwe, cve_id, cvss_vector, cvss_base_score } = values;
  const cve = normalizeCveId(cve_id);
  return {
    title,
    severity,
    asset_types: ASSET_TYPES.filter((t) => asset_types.includes(t)),
    description: description ?? "",
    remediation_recommendation: remediation_recommendation ?? "",
    impact: impact ?? "",
    references: references ?? "",
    cwe: normalizeCweId(cwe ?? "") ?? cwe?.trim() ?? "",
    ...(cve ? { cve_id: cve } : {}),
    ...(source ? { cvss_source: source } : {}),
    ...toCatalogCvssPayload({ cvss_vector, cvss_base_score }),
  };
}
