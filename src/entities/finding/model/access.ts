import type { Access } from "@/shared/lib/access";

/**
 * Cermin aturan temuan di BE (service/vulna_service.go): centang Findings menentukan boleh tidaknya. Satu pembatas
 * dari cakupan: yang mencatat temuan di proyek yang ditugaskan kepadanya (cakupan assigned, boleh membuat) hanya
 * mengubah dan menghapus temuannya sendiri.
 */
const ownFindingsOnly = (access: Access) => access.scope === "assigned" && access.can("findings", "can_create");

export const canRecordFindings = (access: Access) => access.can("findings", "can_create");

export const canEditFinding = (access: Access, isOwner: boolean) =>
  access.can("findings", "can_update") && (!ownFindingsOnly(access) || isOwner);

export const canDeleteFinding = (access: Access, isOwner: boolean) =>
  access.can("findings", "can_delete") && (!ownFindingsOnly(access) || isOwner);

/** Kode temuan manual: hak khusus (technical writer). */
export const canEditFindingCode = (access: Access) => access.can("finding_code", "can_update");
