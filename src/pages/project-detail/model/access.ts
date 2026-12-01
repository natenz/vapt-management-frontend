/**
 * Aturan status dan hak akses halaman proyek, cermin aturan di BE (service/project_service.go) agar
 * kontrol tidak muncul bagi role yang pasti ditolak. BE tetap sumber kebenaran. Dipakai layout
 * (tombol status, tab yang tampil) dan tiap tab (kontrol edit).
 */
import { statusBetween, type ProjectDetail } from "@/entities/project";

// Tahap berlabel `auto` juga maju sendiri saat tanggal selesainya lewat (BE AutoAdvance); tombolnya untuk memajukan lebih cepat.
const PM = ["project_manager", "super_admin"];
export const NEXT: Record<string, { to: string; label: string; roles: string[]; auto?: boolean; back?: { to: string; label: string } }> = {
  // Serah ke PM = kickoff: proyek langsung masuk Scoping, PM menyiapkan aset & pentester di tahap itu.
  Draft: { to: "Scoping", label: "Kickoff proyek", roles: ["tech_lead", "super_admin"] },
  Scoping: { to: "Assessment", label: "Mulai Assessment", roles: PM, auto: true },
  Assessment: { to: "Analysis", label: "Selesai Assessment, mulai Analysis", roles: PM, auto: true },
  Analysis: { to: "Initial Report", label: "Mulai Initial Report", roles: PM, auto: true },
  "Initial Report": { to: "Remediasi", label: "Kirim Initial Report ke klien, mulai Remediasi", roles: ["technical_writer", ...PM], auto: true },
  Remediasi: { to: "Retesting", label: "Klien sudah memperbaiki, mulai Retesting", roles: PM },
  Retesting: { to: "Final Report Drafting", label: "Retesting selesai, mulai susun Final Report", roles: PM, back: { to: "Remediasi", label: "Masih ada yang belum beres, balik ke Remediasi" } },
  "Final Report Drafting": { to: "Final Presentation", label: "Final Report sudah jadi, lanjut ke Final Presentation", roles: PM, auto: true },
  "Final Presentation": { to: "Done", label: "Presentasi sudah selesai, tutup proyek", roles: ["technical_writer", ...PM], auto: true },
};

export function projectAccess(p: ProjectDetail, role: string, sysUserId?: number) {
  const current = p.status?.status_name ?? "Draft";
  // BE: PM hanya boleh mengelola proyek miliknya (pm_id); TL dan Superadmin untuk semua.
  const ownsAsPm = role !== "project_manager" || p.pm_id === sysUserId;
  return {
    current,
    ownsAsPm,
    canOpenReport: role === "technical_writer" || statusBetween(current, "Initial Report", "Done"),
    // PM pemilik mengelola asset di seluruh status proyek.
    canEditAssets: (role === "project_manager" && ownsAsPm) || (current === "Scoping" && role === "super_admin"),
    // Assign pentester per aset: urusan PM pemilik proyek saja (TL hanya buat template dan tim).
    canAssign: role === "project_manager" && ownsAsPm,
    canEditSchedule:
      current !== "Done" && (role === "super_admin" || role === "tech_lead" || (role === "project_manager" && ownsAsPm)),
  };
}

/** Syarat transisi yang belum terpenuhi, cermin BE checkTransitionPreconditions. */
export function advanceBlockReason(p: ProjectDetail, current: string): string | null {
  if (current === "Draft") {
    return p.resources.length === 0 ? "Proyek harus memiliki minimal 1 resource tim." : null;
  }
  if (current !== "Scoping") return null;
  if (p.assets.length === 0) return "Tambahkan minimal 1 assets sebelum Assessment.";
  const allocatedAssetIds = new Set(p.mandays.map((m) => m.asset_id));
  const unallocated = p.assets.find((a) => !allocatedAssetIds.has(a.assets_id));
  return unallocated ? `Asset "${unallocated.asset_name}" belum di-assign pentester di timeline.` : null;
}
