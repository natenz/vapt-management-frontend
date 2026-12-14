import { canEditFindingStatus, FINDING_STATUSES, type Finding, type FindingStatus } from "@/entities/finding";
import type { Access } from "@/shared/lib/access";

// Pencatatan dan penyuntingan findings tersedia di setiap stage proyek.
export const EDITABLE_STATUSES = ["Draft", "Scoping", "Assessment", "Analysis", "Initial Report", "Remediasi", "Retesting", "Final Report Drafting", "Final Presentation", "Done"];

// BE: hanya pentester dan technical writer yang mengubah status temuan; PM dan Tech Lead cuma melihat.
export function allowedFindingStatuses(f: Finding, projectStatus: string, access: Access): FindingStatus[] {
  if (canEditFindingStatus(access, projectStatus)) {
    return [...FINDING_STATUSES];
  }
  return FINDING_STATUSES.includes(f.status as FindingStatus) ? [f.status as FindingStatus] : ["open"];
}
