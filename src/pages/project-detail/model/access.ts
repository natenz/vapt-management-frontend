/**
 * Aturan status dan hak akses halaman proyek, cermin aturan di BE (service/project_service.go) agar
 * kontrol tidak muncul bagi role yang pasti ditolak. BE tetap sumber kebenaran. Dipakai layout
 * (tombol status, tab yang tampil) dan tiap tab (kontrol edit).
 *
 * Aturannya dari hak per menu dan cakupan proyek role yang aktif, bukan nama role, supaya role buatan Super Admin
 * ikut bekerja. Beberapa tombol sengaja lebih sempit dari BE: aset, penugasan, dan pergeseran tahap adalah urusan
 * role berkecakupan "PM" (own_pm) di proyeknya sendiri, dan pengiriman laporan urusan PM atau reviewer
 * (cakupan assigned), seperti yang berlaku untuk lima role bawaan.
 */
import { isReportReviewer, statusBetween, type ProjectDetail } from "@/entities/project";
import type { Access } from "@/shared/lib/access";
import type { PermissionAction } from "@/shared/lib/permissions";

/** Siapa yang menekan tombol sebuah langkah: PM pemilik proyek, atau PM pemilik atau reviewer (cakupan assigned). */
type By = "anyone" | "pm" | "pm_or_reviewer";

// Tahap berlabel `auto` juga maju sendiri saat tanggal selesainya lewat (BE AutoAdvance); tombolnya untuk memajukan lebih cepat.
// `right` = hak yang dicek BE untuk status tujuan: kickoff (Scoping) butuh approve di Projects, pengiriman laporan
// (Remediasi, Final Presentation, Done) approve di Report, sisanya update di Projects.
export const NEXT: Record<
  string,
  { to: string; label: string; right: [string, PermissionAction]; by: By; auto?: boolean; back?: { to: string; label: string } }
> = {
  // Serah ke PM = kickoff: proyek langsung masuk Scoping, PM menyiapkan aset & pentester di tahap itu.
  Draft: { to: "Scoping", label: "Kick off project", right: ["projects", "can_approve"], by: "anyone" },
  Scoping: { to: "Assessment", label: "Start Assessment", right: ["projects", "can_update"], by: "pm", auto: true },
  Assessment: { to: "Analysis", label: "Finish Assessment, start Analysis", right: ["projects", "can_update"], by: "pm", auto: true },
  Analysis: { to: "Initial Report", label: "Start Initial Report", right: ["projects", "can_update"], by: "pm", auto: true },
  "Initial Report": { to: "Remediasi", label: "Send Initial Report to the client, start Remediation", right: ["report", "can_approve"], by: "pm_or_reviewer", auto: true },
  Remediasi: { to: "Retesting", label: "Client has fixed the findings, start Retesting", right: ["projects", "can_update"], by: "pm" },
  Retesting: { to: "Final Report Drafting", label: "Retesting done, start drafting the Final Report", right: ["projects", "can_update"], by: "pm", back: { to: "Remediasi", label: "Some issues remain, back to Remediation" } },
  "Final Report Drafting": { to: "Final Presentation", label: "Final Report is ready, continue to Final Presentation", right: ["report", "can_approve"], by: "pm", auto: true },
  "Final Presentation": { to: "Done", label: "Presentation done, close the project", right: ["report", "can_approve"], by: "pm_or_reviewer", auto: true },
};

/** Role berkecakupan PM yang memegang proyek ini (pm_id = akun yang sedang masuk). */
const isPmOf = (p: ProjectDetail, access: Access, sysUserId?: number) =>
  access.scope === "own_pm" && sysUserId !== undefined && p.pm_id === sysUserId;

/** Cermin canManage di BE: role yang menjangkau semua proyek, atau PM pemilik proyek. */
const manages = (p: ProjectDetail, access: Access, sysUserId?: number) => access.scope === "all" || isPmOf(p, access, sysUserId);

/** Apakah akun ini boleh menekan tombol langkah status berikutnya (kosong kalau proyek sudah Done). */
export function canAdvanceStatus(p: ProjectDetail, access: Access, sysUserId?: number): boolean {
  const step = NEXT[p.status?.status_name ?? "Draft"];
  if (!step || !access.can(step.right[0], step.right[1])) return false;
  if (step.by === "anyone") return true;
  return isPmOf(p, access, sysUserId) || (step.by === "pm_or_reviewer" && access.scope === "assigned");
}

export function projectAccess(p: ProjectDetail, access: Access, sysUserId?: number) {
  const current = p.status?.status_name ?? "Draft";
  const pmOwner = isPmOf(p, access, sysUserId);
  return {
    current,
    canOpenReport: access.can("report") && (isReportReviewer(access) || statusBetween(current, "Initial Report", "Done")),
    // PM pemilik mengelola asset di seluruh status proyek.
    canEditAssets: pmOwner && access.can("assets", "can_update"),
    canAddAssets: pmOwner && access.can("assets", "can_create"),
    canDeleteAssets: pmOwner && access.can("assets", "can_delete"),
    // Assign pentester per aset: urusan PM pemilik proyek saja (TL hanya buat template dan tim).
    canAssign: pmOwner && access.can("schedule", "can_create"),
    canEditSchedule: current !== "Done" && access.can("schedule", "can_update") && manages(p, access, sysUserId),
  };
}

/** Syarat transisi yang belum terpenuhi, cermin BE checkTransitionPreconditions. */
export function advanceBlockReason(p: ProjectDetail, current: string): string | null {
  if (current === "Draft") {
    return p.resources.length === 0 ? "The project needs at least 1 team resource." : null;
  }
  if (current !== "Scoping") return null;
  if (p.assets.length === 0) return "Add at least 1 asset before Assessment.";
  const allocatedAssetIds = new Set(p.mandays.map((m) => m.asset_id));
  const unallocated = p.assets.find((a) => !allocatedAssetIds.has(a.assets_id));
  return unallocated ? `Asset "${unallocated.asset_name}" has no pentester assigned in the timeline.` : null;
}
