import { z } from "zod";
import {
  applicationFindingInput,
  applicationFindingSchema,
  cvssFormValuesOf,
  findingKind,
  FINDING_STATUSES,
  networkFindingInput,
  networkFindingSchema,
  SEVERITIES,
  type Finding,
} from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { refineCvss } from "@/shared/lib/cvss";

export type FindingAsset = ProjectDetail["assets"][number];

/** Isian temuan yang bisa diubah, dipakai popup Edit finding dan editor report. */
export const findingFormSchema = z.object({
  ...networkFindingSchema.shape,
  ...applicationFindingSchema.shape,
  status: z.enum(FINDING_STATUSES),
  status_note: z.string().max(500),
  catalog_vulna_id: z.string(),
  finding_code: z
    .string()
    .trim()
    .max(30, "Code can be at most 30 characters")
    .refine((v) => v === "" || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v), "Only letters, numbers, dots, underscores and hyphens"),
  custom_title: z.string().trim().min(1, "Title is required").max(255, "Title can be at most 255 characters"),
  severity: z.enum(SEVERITIES),
  cvss_vector: z.string().max(2000, "CVSS vector can be at most 2000 characters"),
  cvss_base_score: z.string(),
  endpoint: z.string(),
  owasp_category: z.string(),
}).superRefine((v, ctx) => {
  refineCvss(v, ctx);
  if (v.status === "closed_with_note" && !v.status_note.trim()) ctx.addIssue({ code: "custom", path: ["status_note"], message: "Enter why the finding is closed with a note" });
});
export type FindingFormValues = z.infer<typeof findingFormSchema>;

/** Isian awal dari temuan tersimpan; target yang kosong diisi dari asset-nya. */
export function findingFormValues(f: Finding, asset?: FindingAsset): FindingFormValues {
  return {
    ...networkFindingInput(f),
    ...applicationFindingInput(f, findingKind(asset?.asset_type)),
    app_name: f.app_name || asset?.asset_name || "",
    ip_domain: f.ip_domain || asset?.domain || asset?.ip_address || "",
    device_name: f.device_name || asset?.asset_name || "",
    ip_address: f.ip_address || asset?.ip_address || "",
    status: f.status as FindingFormValues["status"],
    status_note: f.status_note ?? "",
    catalog_vulna_id: f.catalog_vulna_id == null ? "" : String(f.catalog_vulna_id),
    finding_code: f.finding_code ?? "",
    custom_title: f.custom_title,
    severity: f.severity as FindingFormValues["severity"],
    ...cvssFormValuesOf(f),
    endpoint: f.endpoint ?? "",
    owasp_category: f.owasp_category ?? "",
  };
}

export const findingCveIds = (f: Finding) => (f.cves ?? []).map((c) => c.cve_id);
