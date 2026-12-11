import type { Access } from "@/shared/lib/access";

/**
 * Cermin aturan temuan di BE (service/vulna_service.go): hak per menu dan cakupan proyek role yang aktif. Yang
 * mencatat temuan di proyek yang ditugaskan kepadanya (cakupan assigned, boleh membuat) hanya mengubah dan menghapus
 * temuannya sendiri; yang hanya meninjau, atau menjangkau semua proyek, boleh semuanya.
 */
const ownFindingsOnly = (access: Access) => access.scope === "assigned" && access.can("findings", "can_create");

/** Tombol tambah temuan. Role yang menjangkau semua proyek tidak mencatat temuan lewat halaman proyek. */
export const canRecordFindings = (access: Access) => ownFindingsOnly(access);

export const canEditFinding = (access: Access, isOwner: boolean) =>
  access.can("findings", "can_update") && (!ownFindingsOnly(access) || isOwner);

export const canDeleteFinding = (access: Access, isOwner: boolean) =>
  access.can("findings", "can_delete") && (access.scope === "all" || isOwner);

/** Kode temuan manual: hak khusus (technical writer). */
export const canEditFindingCode = (access: Access) => access.can("finding_code", "can_update");
