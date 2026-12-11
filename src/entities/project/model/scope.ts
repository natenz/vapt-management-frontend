/**
 * Ruang lingkup dan otorisasi proyek (rules of engagement): metode pengujian, batasan scope, dan surat izin.
 * Aturan ubah di sini mencerminkan BE (service/project_service.go projectUpdateStatuses); BE tetap sumber kebenaran.
 * Isian ini hanya pengingat: tidak ada yang menahan perpindahan status karena RoE kosong.
 */
import type { Access } from "@/shared/lib/access";
import type { ProjectDetail, TestMethod } from "./types";

export const TEST_METHODS: readonly { value: TestMethod; label: string }[] = [
  { value: "black_box", label: "Black Box" },
  { value: "grey_box", label: "Grey Box" },
  { value: "white_box", label: "White Box" },
];

/** Proyek lama (atau respons tanpa field) dibaca sebagai Black Box, sama seperti report. */
export function testMethodLabel(value: string | null | undefined): string {
  return TEST_METHODS.find((m) => m.value === value)?.label ?? "Black Box";
}

const currentStatus = (p: ProjectDetail) => p.status?.status_name ?? "Draft";

/**
 * Perlu hak update di Projects. Role yang menjangkau semua proyek (tech lead): hanya di Draft dan Scoping. Role
 * berkecakupan PM, di proyek miliknya: di semua status sebelum Done, karena surat izin dan batasan bisa berubah
 * selama pengujian.
 */
export function canEditProjectScope(p: ProjectDetail, access: Access, sysUserId?: number): boolean {
  if (!access.can("projects", "can_update")) return false;
  const status = currentStatus(p);
  if (access.scope === "all") return status === "Draft" || status === "Scoping";
  if (access.scope === "own_pm") return sysUserId !== undefined && p.pm_id === sysUserId && status !== "Done";
  return false;
}

export function hasAuthorization(p: ProjectDetail): boolean {
  return (p.rules_of_engagement ?? "").trim() !== "";
}

/** Peringatan lunak untuk kartu Ringkasan; null bila RoE sudah terisi atau proyek sudah Done. */
export function scopeWarning(p: ProjectDetail): string | null {
  if (hasAuthorization(p)) return null;
  const status = currentStatus(p);
  if (status === "Done") return null;
  if (status === "Draft" || status === "Scoping") {
    return "No client authorization yet. It should be filled in before Assessment starts.";
  }
  return "Rules of engagement are not filled in. Record the permission letter and testing limits of this project.";
}
