import { describe, expect, it } from "vitest";
import { PROJECT_STATUSES, statusBetween, type ProjectDetail } from "@/entities/project";
import { accessFor, BUILT_IN_ROLES } from "@/shared/testing/default-access";
import { buildAccess } from "@/shared/lib/access";
import { canAdvanceStatus, NEXT, projectAccess } from "./access";

// Aturan lama berdasar nama role. Dibiarkan di sini sebagai acuan: dengan hak bawaan, aturan berbasis centang harus
// memberi hasil yang sama untuk lima role bawaan. Super Admin dilewati: sejak 10 Des 2026 ia tidak punya hak proyek
// dan tidak bisa membuka halaman proyek, jadi aturan lama untuknya tidak pernah terpakai.
// Satu yang berubah (11 Des): writer, yang punya centang Report approve, juga bisa menekan langkah laporan final.
const OLD_NEXT_ROLES: Record<string, string[]> = {
  Draft: ["tech_lead"],
  Scoping: ["project_manager"],
  Assessment: ["project_manager"],
  Analysis: ["project_manager"],
  "Initial Report": ["technical_writer", "project_manager"],
  Remediasi: ["project_manager"],
  Retesting: ["project_manager"],
  "Final Report Drafting": ["technical_writer", "project_manager"],
  "Final Presentation": ["technical_writer", "project_manager"],
};

function oldAccess(p: ProjectDetail, role: string, sysUserId?: number) {
  const current = p.status?.status_name ?? "Draft";
  const ownsAsPm = role !== "project_manager" || p.pm_id === sysUserId;
  return {
    current,
    canOpenReport: role === "technical_writer" || statusBetween(current, "Initial Report", "Done"),
    canEditAssets: role === "project_manager" && ownsAsPm,
    canAssign: role === "project_manager" && ownsAsPm,
    canEditSchedule: current !== "Done" && (role === "tech_lead" || (role === "project_manager" && ownsAsPm)),
    canAdvance: (OLD_NEXT_ROLES[current] ?? []).includes(role) && ownsAsPm,
  };
}

const ME = 3;
const project = (status: string, pmId: number) => ({ project_id: 1, pm_id: pmId, status: { status_process_id: 1, status_name: status } }) as ProjectDetail;

describe("aturan halaman proyek berbasis hak = aturan lama berbasis role (lima role bawaan)", () => {
  for (const role of BUILT_IN_ROLES.filter((r) => r !== "super_admin")) {
    for (const status of PROJECT_STATUSES) {
      for (const owner of [true, false]) {
        it(`${role} di ${status}, ${owner ? "PM proyek ini" : "bukan PM proyek ini"}`, () => {
          const p = project(status, owner ? ME : ME + 1);
          const access = accessFor(role);
          const old = oldAccess(p, role, ME);
          const now = projectAccess(p, access, ME);
          expect(now.current).toBe(old.current);
          expect(now.canOpenReport, "canOpenReport").toBe(old.canOpenReport);
          expect(now.canEditAssets, "canEditAssets").toBe(old.canEditAssets);
          expect(now.canAssign, "canAssign").toBe(old.canAssign);
          expect(now.canEditSchedule, "canEditSchedule").toBe(old.canEditSchedule);
          expect(canAdvanceStatus(p, access, ME), "canAdvance").toBe(old.canAdvance);
        });
      }
    }
  }
});

describe("role buatan Super Admin", () => {
  const rights = (menus: Record<string, string[]>, scope: string) =>
    buildAccess(
      Object.entries(menus).map(([menu_key, actions]) => ({
        menu_key,
        menu_name: menu_key,
        can_read: actions.includes("read"),
        can_create: actions.includes("create"),
        can_update: actions.includes("update"),
        can_delete: actions.includes("delete"),
        can_approve: actions.includes("approve"),
        can_print: actions.includes("print"),
      })),
      scope,
    );

  it("tanpa hak jadwal, tidak ada tombol jadwal atau asset", () => {
    const viewer = rights({ projects: ["read"], report: ["read"] }, "all");
    const now = projectAccess(project("Assessment", 9), viewer, ME);
    expect(now.canEditSchedule).toBe(false);
    expect(now.canEditAssets).toBe(false);
    expect(now.canAssign).toBe(false);
    expect(canAdvanceStatus(project("Assessment", 9), viewer, ME)).toBe(false);
  });

  it("cakupan PM dengan hak PM mendapat tombol PM di proyek miliknya saja", () => {
    const leadLike = rights({ projects: ["read", "update"], project_stages: ["update"], assets: ["read", "update"], schedule: ["read", "create", "update"], report: ["read", "approve"] }, "own_pm");
    expect(projectAccess(project("Scoping", ME), leadLike, ME).canEditAssets).toBe(true);
    expect(projectAccess(project("Scoping", ME + 1), leadLike, ME).canEditAssets).toBe(false);
    expect(canAdvanceStatus(project("Scoping", ME), leadLike, ME)).toBe(true);
    expect(canAdvanceStatus(project("Scoping", ME + 1), leadLike, ME)).toBe(false);
  });

  it("langkah kickoff cukup dengan hak approve di Projects, berapa pun cakupannya", () => {
    const approver = rights({ projects: ["read", "approve"] }, "own_pm");
    expect(canAdvanceStatus(project("Draft", 9), approver, ME)).toBe(true);
  });

  it("mencentang hak asset dan jadwal memberi tombolnya, apa pun cakupannya", () => {
    for (const scope of ["all", "assigned"]) {
      const helper = rights({ assets: ["read", "create", "update", "delete"], schedule: ["read", "create"] }, scope);
      const early = projectAccess(project("Scoping", 9), helper, ME);
      expect(early.canAddAssets, scope).toBe(true);
      expect(early.canEditAssets, scope).toBe(true);
      expect(early.canDeleteAssets, scope).toBe(true);
      expect(early.canAssign, scope).toBe(true);
      // BE: di luar PM proyek, asset hanya bisa diubah di Draft dan Scoping, penugasan sampai sebelum Done.
      const running = projectAccess(project("Assessment", 9), helper, ME);
      expect(running.canAddAssets, scope).toBe(false);
      expect(running.canEditAssets, scope).toBe(false);
      expect(running.canAssign, scope).toBe(true);
      expect(projectAccess(project("Done", 9), helper, ME).canAssign, scope).toBe(false);
    }
  });

  it("mengubah dan melepas penugasan punya centang sendiri di Schedule", () => {
    const adder = projectAccess(project("Scoping", 9), rights({ schedule: ["read", "create"] }, "all"), ME);
    expect([adder.canAssign, adder.canReschedule, adder.canUnassign]).toEqual([true, false, false]);
    const full = projectAccess(project("Scoping", 9), rights({ schedule: ["read", "create", "update", "delete"] }, "all"), ME);
    expect([full.canReschedule, full.canUnassign]).toEqual([true, true]);
    expect(projectAccess(project("Done", 9), rights({ schedule: ["update", "delete"] }, "all"), ME).canUnassign).toBe(false);
  });

  it("hapus proyek mengikuti centang Projects delete, di tahap mana pun; PM hanya proyeknya", () => {
    expect(projectAccess(project("Done", 9), accessFor("tech_lead"), ME).canDeleteProject).toBe(true);
    expect(projectAccess(project("Draft", ME), accessFor("project_manager"), ME).canDeleteProject).toBe(false);
    const deleter = rights({ projects: ["read", "delete"] }, "own_pm");
    expect(projectAccess(project("Assessment", ME), deleter, ME).canDeleteProject).toBe(true);
    expect(projectAccess(project("Assessment", ME + 1), deleter, ME).canDeleteProject).toBe(false);
  });

  it("tahap dipindah oleh siapa pun yang dicentang Move project stages", () => {
    const mover = rights({ projects: ["read"], project_stages: ["update"] }, "all");
    expect(canAdvanceStatus(project("Assessment", 9), mover, ME)).toBe(true);
    const editor = rights({ projects: ["read", "update"] }, "own_pm");
    expect(canAdvanceStatus(project("Assessment", ME), editor, ME)).toBe(false);
  });

  it("mengirim laporan mengikuti centang Report approve", () => {
    const sender = rights({ report: ["read", "approve"] }, "all");
    expect(canAdvanceStatus(project("Initial Report", 9), sender, ME)).toBe(true);
    expect(canAdvanceStatus(project("Final Report Drafting", 9), sender, ME)).toBe(true);
    expect(canAdvanceStatus(project("Initial Report", 9), rights({ report: ["read"] }, "all"), ME)).toBe(false);
  });

  it("setiap tahap punya langkah berikutnya kecuali Done", () => {
    expect(Object.keys(NEXT)).toEqual(PROJECT_STATUSES.filter((s) => s !== "Done"));
  });
});
