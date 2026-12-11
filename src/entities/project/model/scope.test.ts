import { describe, expect, it } from "vitest";
import { canEditProjectScope, hasAuthorization, scopeWarning, testMethodLabel, TEST_METHODS } from "./scope";
import { accessFor } from "@/shared/testing/default-access";
import { buildAccess } from "@/shared/lib/access";
import type { ProjectDetail } from "./types";

const project = (status: string, extra: Partial<ProjectDetail> = {}): ProjectDetail => ({
  project_id: 1, project_name: "HRIS", client_name: "Client", pm_id: 3, total_mandays: 0, projected_mandays: 0,
  status: { status_process_id: 1, status_name: status }, resources: [], assets: [], mandays: [], stages: [], ...extra,
});

describe("metode pengujian", () => {
  it("memberi label dan mengembalikan Black Box untuk proyek lama tanpa metode", () => {
    expect(testMethodLabel("grey_box")).toBe("Grey Box");
    expect(testMethodLabel("white_box")).toBe("White Box");
    expect(testMethodLabel("black_box")).toBe("Black Box");
    expect(testMethodLabel(undefined)).toBe("Black Box");
    expect(testMethodLabel("")).toBe("Black Box");
    expect(TEST_METHODS.map((m) => m.value)).toEqual(["black_box", "grey_box", "white_box"]);
  });
});

describe("canEditProjectScope (cermin aturan BE)", () => {
  it("tech lead hanya di Draft dan Scoping", () => {
    const access = accessFor("tech_lead");
    expect(canEditProjectScope(project("Draft"), access, 1)).toBe(true);
    expect(canEditProjectScope(project("Scoping"), access, 1)).toBe(true);
    expect(canEditProjectScope(project("Assessment"), access, 1)).toBe(false);
    expect(canEditProjectScope(project("Done"), access, 1)).toBe(false);
  });

  it("super admin tidak mengurus proyek (hanya user dan hak akses)", () => {
    expect(canEditProjectScope(project("Draft"), accessFor("super_admin"), 1)).toBe(false);
  });

  it("PM pemilik di semua status sebelum Done", () => {
    for (const status of ["Draft", "Scoping", "Assessment", "Analysis", "Initial Report", "Remediasi", "Retesting", "Final Report Drafting", "Final Presentation"]) {
      expect(canEditProjectScope(project(status), accessFor("project_manager"), 3), status).toBe(true);
    }
    expect(canEditProjectScope(project("Done"), accessFor("project_manager"), 3)).toBe(false);
  });

  it("role lain yang dicentang update di Projects bisa mengubah di Draft dan Scoping", () => {
    const helper = buildAccess([{ menu_key: "projects", menu_name: "Projects", can_read: true, can_create: false, can_update: true, can_delete: false, can_approve: false, can_print: false }], "assigned");
    expect(canEditProjectScope(project("Scoping"), helper, 9)).toBe(true);
    expect(canEditProjectScope(project("Assessment"), helper, 9)).toBe(false);
  });

  it("PM proyek lain, pentester, dan technical writer tidak bisa mengubah", () => {
    expect(canEditProjectScope(project("Assessment"), accessFor("project_manager"), 4)).toBe(false);
    expect(canEditProjectScope(project("Draft"), accessFor("pentester"), 3)).toBe(false);
    expect(canEditProjectScope(project("Draft"), accessFor("technical_writer"), 3)).toBe(false);
    expect(canEditProjectScope(project("Draft"), accessFor("project_manager"), undefined)).toBe(false);
  });
});

describe("scopeWarning", () => {
  it("tidak memperingatkan jika RoE sudah terisi, termasuk bila hanya spasi tidak dihitung", () => {
    expect(scopeWarning(project("Scoping", { rules_of_engagement: "Surat izin No. 12" }))).toBeNull();
    expect(scopeWarning(project("Scoping", { rules_of_engagement: "   \n " }))).toMatch(/authorization/i);
  });

  it("kata-katanya mengikuti tahap: sebelum Assessment, lalu sesudahnya", () => {
    expect(scopeWarning(project("Draft"))).toMatch(/before Assessment/);
    expect(scopeWarning(project("Scoping"))).toMatch(/before Assessment/);
    const running = scopeWarning(project("Assessment"));
    expect(running).toMatch(/not filled in/i);
    expect(running).not.toMatch(/before Assessment/);
    expect(scopeWarning(project("Remediasi"))).toMatch(/not filled in/i);
  });

  it("tidak muncul di proyek Done", () => {
    expect(scopeWarning(project("Done"))).toBeNull();
  });
});

describe("hasAuthorization", () => {
  it("true hanya jika RoE berisi teks", () => {
    expect(hasAuthorization(project("Draft"))).toBe(false);
    expect(hasAuthorization(project("Draft", { rules_of_engagement: " " }))).toBe(false);
    expect(hasAuthorization(project("Draft", { rules_of_engagement: "Surat izin" }))).toBe(true);
  });
});
