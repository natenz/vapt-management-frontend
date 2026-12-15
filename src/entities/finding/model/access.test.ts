import { describe, expect, it } from "vitest";
import { buildAccess } from "@/shared/lib/access";
import { accessFor, BUILT_IN_ROLES } from "@/shared/testing/default-access";
import { canAddEvidence, canDeleteEvidence, canDeleteFinding, canEditFinding, canEditFindingCode, canRecordFindings } from "./access";
import { canEditFindingStatus, FINDING_STATUS_STAGES } from "./network-finding";

// Aturan lama berdasar nama role, dipertahankan sebagai acuan untuk hak bawaan. Super Admin dilewati: tidak membuka
// proyek lagi.
const old = {
  record: (role: string) => role === "pentester",
  edit: (role: string, owner: boolean) => ["tech_lead", "technical_writer"].includes(role) || (role === "pentester" && owner),
  remove: (role: string, owner: boolean) => role === "tech_lead" || (role === "pentester" && owner),
  code: (role: string) => role === "technical_writer",
  status: (role: string, stage: string) => ["pentester", "technical_writer"].includes(role) && FINDING_STATUS_STAGES.includes(stage),
};

describe("aturan temuan berbasis hak = aturan lama berbasis role (lima role bawaan)", () => {
  for (const role of BUILT_IN_ROLES.filter((r) => r !== "super_admin")) {
    const access = accessFor(role);
    it(`${role}: catat, ubah, hapus, kode manual`, () => {
      expect(canRecordFindings(access), "catat").toBe(old.record(role));
      expect(canEditFindingCode(access), "kode manual").toBe(old.code(role));
      for (const owner of [true, false]) {
        expect(canEditFinding(access, owner), `ubah, pemilik=${owner}`).toBe(old.edit(role, owner));
        expect(canDeleteFinding(access, owner), `hapus, pemilik=${owner}`).toBe(old.remove(role, owner));
      }
    });
    it(`${role}: ubah status di tiap tahap`, () => {
      for (const stage of ["Draft", "Scoping", "Assessment", "Analysis", "Initial Report", "Remediasi", "Retesting", "Final Report Drafting", "Final Presentation", "Done"]) {
        expect(canEditFindingStatus(access, stage), stage).toBe(old.status(role, stage));
      }
    });
  }
});

describe("role buatan Super Admin", () => {
  const rights = (findings: string[], scope: string) =>
    buildAccess(
      [{ menu_key: "findings", menu_name: "Findings", can_read: findings.includes("r"), can_create: findings.includes("c"), can_update: findings.includes("u"), can_delete: findings.includes("d"), can_approve: findings.includes("a"), can_print: false }],
      scope,
    );

  it("pencatat yang berkecakupan assigned hanya mengubah dan menghapus temuannya sendiri", () => {
    const recorder = rights(["r", "c", "u", "d"], "assigned");
    expect(canRecordFindings(recorder)).toBe(true);
    expect(canEditFinding(recorder, true)).toBe(true);
    expect(canEditFinding(recorder, false)).toBe(false);
    expect(canDeleteFinding(recorder, false)).toBe(false);
  });

  it("peninjau (update tanpa create) mengubah temuan siapa pun", () => {
    const reviewer = rights(["r", "u"], "assigned");
    expect(canRecordFindings(reviewer)).toBe(false);
    expect(canEditFinding(reviewer, false)).toBe(true);
  });

  it("tanpa hak update atau delete tidak ada tombolnya", () => {
    const reader = rights(["r"], "all");
    expect(canEditFinding(reader, true)).toBe(false);
    expect(canDeleteFinding(reader, true)).toBe(false);
    expect(canEditFindingStatus(reader, "Assessment")).toBe(false);
  });

  it("role yang menjangkau semua proyek menghapus temuan siapa pun kalau punya hak delete", () => {
    expect(canDeleteFinding(rights(["r", "d"], "all"), false)).toBe(true);
  });

  it("centang create memberi tombol catat temuan, apa pun cakupannya", () => {
    for (const scope of ["all", "own_pm", "assigned"]) expect(canRecordFindings(rights(["r", "c"], scope)), scope).toBe(true);
  });

  it("peninjau yang dicentang delete menghapus temuan siapa pun", () => {
    expect(canDeleteFinding(rights(["r", "d"], "assigned"), false)).toBe(true);
    expect(canDeleteFinding(rights(["r", "d"], "own_pm"), false)).toBe(true);
  });
});

describe("foto evidence di temuan yang sudah disimpan", () => {
  // Cermin BE: tambah = hak create Findings; hapus = hak delete, dan pencatat berkecakupan assigned hanya foto buatannya.
  it("lima role bawaan: hanya pentester menambah; Tech Lead menghapus foto siapa pun, pentester foto miliknya", () => {
    const can = (role: (typeof BUILT_IN_ROLES)[number]) => ({
      add: canAddEvidence(accessFor(role)),
      removeOwn: canDeleteEvidence(accessFor(role), true),
      removeOther: canDeleteEvidence(accessFor(role), false),
    });
    expect(can("pentester")).toEqual({ add: true, removeOwn: true, removeOther: false });
    expect(can("tech_lead")).toEqual({ add: false, removeOwn: true, removeOther: true });
    expect(can("project_manager")).toEqual({ add: false, removeOwn: false, removeOther: false });
    expect(can("technical_writer")).toEqual({ add: false, removeOwn: false, removeOther: false });
  });

  it("role buatan: centang create dan delete menentukan, cakupan assigned membatasi hapus ke foto sendiri", () => {
    const rights = (letters: string, scope: string) =>
      buildAccess(
        [{ menu_key: "findings", menu_name: "Findings", can_read: true, can_create: letters.includes("c"), can_update: false, can_delete: letters.includes("d"), can_approve: false, can_print: false }],
        scope,
      );
    expect(canAddEvidence(rights("c", "own_pm"))).toBe(true);
    expect(canAddEvidence(rights("d", "all"))).toBe(false);
    // Tanpa hak create, cakupan assigned tidak membatasi: peninjau yang dicentang delete menghapus foto siapa pun.
    expect(canDeleteEvidence(rights("d", "assigned"), false)).toBe(true);
    expect(canDeleteEvidence(rights("cd", "assigned"), false)).toBe(false);
    expect(canDeleteEvidence(rights("cd", "assigned"), true)).toBe(true);
    expect(canDeleteEvidence(rights("c", "all"), true)).toBe(false);
  });
});
