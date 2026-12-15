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

/**
 * Foto evidence di temuan yang sudah disimpan, cermin BE (UploadEvidence dan DeleteEvidence): menambah butuh hak create
 * Findings, menghapus butuh hak delete, dan pencatat berkecakupan assigned hanya menghapus foto yang ia unggah sendiri.
 */
export const canAddEvidence = (access: Access) => access.can("findings", "can_create");

export const canDeleteEvidence = (access: Access, uploadedByMe: boolean) =>
  access.can("findings", "can_delete") && (!ownFindingsOnly(access) || uploadedByMe);

/** Kode temuan manual: hak khusus (technical writer). */
export const canEditFindingCode = (access: Access) => access.can("finding_code", "can_update");
