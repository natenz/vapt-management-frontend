import { z } from "zod";
import type { Access } from "@/shared/lib/access";
import { normalizeAssetType } from "@/shared/lib/asset-type";

export const isNetworkAsset = (type?: string | null) =>
  normalizeAssetType(type) === "network";

export const NETWORK_TEXT_FIELDS = [
  ["test_scenario", "Test Scenario", 20000],
  ["description", "Description", 20000],
  ["impact", "Impact", 20000],
  ["recommendation", "Recommendation", 20000],
  ["references", "References", 10000],
  ["pentester_note", "Pentester Note", 20000],
] as const;

export const networkFindingSchema = z.object({
  device_name: z.string().trim().max(255).optional(),
  ip_address: z.string().trim().refine((v) => !v || z.ipv4().safeParse(v).success || z.ipv6().safeParse(v).success, "Enter a valid IPv4 or IPv6 address").optional(),
  test_scenario: z.string().max(20000).optional(),
  description: z.string().max(20000).optional(),
  impact: z.string().max(20000).optional(),
  recommendation: z.string().max(20000).optional(),
  references: z.string().max(10000).optional(),
  cwe: z.string().trim().max(255).optional(),
  pentester_note: z.string().max(20000).optional(),
});
export type NetworkFindingValues = z.infer<typeof networkFindingSchema>;

/** Hanya kolom detail yang diisi form; status tetap mengikuti alur status finding. */
export function networkFindingInput(values: Partial<Record<keyof NetworkFindingValues, string | null>>) {
  return Object.fromEntries(Object.keys(networkFindingSchema.shape).map((key) => [key, values[key as keyof NetworkFindingValues] ?? ""])) as Record<keyof NetworkFindingValues, string>;
}

export const FINDING_STATUS_STAGES = ["Assessment", "Analysis", "Initial Report", "Retesting", "Final Report Drafting"];
/** Status temuan diputuskan yang boleh approve di Findings (pentester dan technical writer), hanya di tahap terbuka. */
export const canEditFindingStatus = (access: Access, stage: string) =>
  access.can("findings", "can_approve") && FINDING_STATUS_STAGES.includes(stage);
