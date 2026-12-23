import { describe, expect, it } from "vitest";
import type { Finding } from "@/entities/finding";
import { buildAccess } from "@/shared/lib/access";
import { accessFor, permissionsFor, type BuiltInRole } from "@/shared/testing/default-access";
import { reportAccess } from "./access";

const ME = 4;
const mine = { finding: { pentester_id: ME } as Finding };
const theirs = { finding: { pentester_id: 9 } as Finding };
const text = {};

describe("reportAccess", () => {
  it.each([
    // role, editor, seluruh report, temuan sendiri, temuan orang lain, teks
    ["technical_writer", true, true, true, true, true],
    ["pentester", true, false, true, false, false],
    ["project_manager", false, false, false, false, false],
    ["tech_lead", false, false, false, false, false],
  ] as const)("%s", (role: BuiltInRole, editor, whole, own, other, texts) => {
    const access = reportAccess(accessFor(role), ME);
    expect(access).toMatchObject({ editor, whole, canComment: true });
    expect([mine, theirs, text].map(access.canEdit)).toEqual([own, other, texts]);
  });

  it("Whole report saja sudah cukup untuk membuka editor", () => {
    const only = buildAccess(permissionsFor("technical_writer").map((p) => (p.menu_key === "report" ? { ...p, can_update: false, can_create: false } : p)), "assigned");
    expect(reportAccess(only, ME)).toMatchObject({ editor: true, whole: true, canComment: false });
  });

  it("belum ada yang login: temuan tanpa pemilik yang cocok tidak bisa diedit", () => {
    expect(reportAccess(accessFor("pentester"), undefined).canEdit(theirs)).toBe(false);
  });
});
