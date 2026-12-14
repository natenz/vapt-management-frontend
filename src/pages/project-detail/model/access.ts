/**
 * Aturan status dan hak akses halaman proyek, cermin aturan di BE (service/project_service.go) agar
 * kontrol tidak muncul bagi yang pasti ditolak. BE tetap sumber kebenaran. Dipakai layout
 * (tombol status, tab yang tampil) dan tiap tab (kontrol edit).
 *
 * Boleh tidaknya sesuatu ditentukan centang di Role Permissions, bukan nama role. Cakupan role hanya menentukan
 * proyek mana: yang berkecakupan PM (own_pm) hanya proyek yang dia pimpin, yang lain semua proyek yang bisa dia buka.
 */
import { canOpenReport, type ProjectDetail } from "@/entities/project";
import type { Access } from "@/shared/lib/access";
import type { PermissionAction } from "@/shared/lib/permissions";

type Right = [menu: string, action: PermissionAction];

/** Centang yang dicek BE untuk status tujuan. */
const KICKOFF: Right = ["projects", "can_approve"];
const STAGE: Right = ["project_stages", "can_update"];
const SEND_REPORT: Right = ["report", "can_approve"];

// Tahap berlabel `auto` juga maju sendiri saat tanggal selesainya lewat (BE AutoAdvance); tombolnya untuk memajukan lebih cepat.
export const NEXT: Record<string, { to: string; label: string; right: Right; auto?: boolean; back?: { to: string; label: string } }> = {
  // Serah ke PM = kickoff: proyek langsung masuk Scoping, PM menyiapkan aset & pentester di tahap itu.
  Draft: { to: "Scoping", label: "Kick off project", right: KICKOFF },
  Scoping: { to: "Assessment", label: "Start Assessment", right: STAGE, auto: true },
  Assessment: { to: "Analysis", label: "Finish Assessment, start Analysis", right: STAGE, auto: true },
  Analysis: { to: "Initial Report", label: "Start Initial Report", right: STAGE, auto: true },
  "Initial Report": { to: "Remediasi", label: "Send Initial Report to the client, start Remediation", right: SEND_REPORT, auto: true },
  Remediasi: { to: "Retesting", label: "Client has fixed the findings, start Retesting", right: STAGE },
  Retesting: { to: "Final Report Drafting", label: "Retesting done, start drafting the Final Report", right: STAGE, back: { to: "Remediasi", label: "Some issues remain, back to Remediation" } },
  "Final Report Drafting": { to: "Final Presentation", label: "Final Report is ready, continue to Final Presentation", right: SEND_REPORT, auto: true },
  "Final Presentation": { to: "Done", label: "Presentation done, close the project", right: SEND_REPORT, auto: true },
};

/** Cermin canManage di BE: role berkecakupan PM hanya menyentuh proyek yang dia pimpin. */
const reaches = (p: ProjectDetail, access: Access, sysUserId?: number) =>
  access.scope !== "own_pm" || (sysUserId !== undefined && p.pm_id === sysUserId);

/** Apakah akun ini boleh menekan tombol langkah status berikutnya (kosong kalau proyek sudah Done). */
export function canAdvanceStatus(p: ProjectDetail, access: Access, sysUserId?: number): boolean {
  const step = NEXT[p.status?.status_name ?? "Draft"];
  if (!step || !access.can(...step.right)) return false;
  return step.right === KICKOFF || reaches(p, access, sysUserId);
}

export function projectAccess(p: ProjectDetail, access: Access, sysUserId?: number) {
  const current = p.status?.status_name ?? "Draft";
  const mine = reaches(p, access, sysUserId);
  // BE: PM proyek mengubah asset dan penugasan di semua tahap. Yang lain: asset hanya di Draft dan Scoping,
  // penugasan sampai sebelum Done.
  const asPm = access.scope === "own_pm";
  const assetsOpen = mine && (asPm || current === "Draft" || current === "Scoping");
  const teamOpen = mine && (asPm || current !== "Done");
  return {
    current,
    canOpenReport: canOpenReport(access, current),
    canEditAssets: assetsOpen && access.can("assets", "can_update"),
    canAddAssets: assetsOpen && access.can("assets", "can_create"),
    canDeleteAssets: assetsOpen && access.can("assets", "can_delete"),
    canAssign: teamOpen && access.can("schedule", "can_create"),
    canReschedule: teamOpen && access.can("schedule", "can_update"),
    canUnassign: teamOpen && access.can("schedule", "can_delete"),
    canEditSchedule: mine && current !== "Done" && access.can("schedule", "can_update"),
    canDeleteProject: mine && access.can("projects", "can_delete"),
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
