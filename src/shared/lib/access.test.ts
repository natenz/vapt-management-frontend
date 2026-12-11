import { describe, expect, it } from "vitest";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { buildAccess } from "./access";

const none = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };
const permissions: RoleMenuPermission[] = [
  { menu_key: "projects", menu_name: "Projects", ...none, can_read: true, can_update: true },
  { menu_key: "catalog", menu_name: "Catalog", ...none, can_read: true },
];

describe("buildAccess", () => {
  it("can() membaca hak dari daftar izin, read sebagai bawaan", () => {
    const access = buildAccess(permissions, "own_pm");
    expect(access.can("projects")).toBe(true);
    expect(access.can("projects", "can_update")).toBe(true);
    expect(access.can("projects", "can_delete")).toBe(false);
    expect(access.can("findings")).toBe(false);
  });

  it("cakupan proyek hanya dikenal kalau salah satu dari tiga nilai BE", () => {
    expect(buildAccess(permissions, "all").scope).toBe("all");
    expect(buildAccess(permissions, "assigned").scope).toBe("assigned");
    expect(buildAccess(permissions, "something").scope).toBeUndefined();
    expect(buildAccess(permissions, null).scope).toBeUndefined();
  });

  it("izin yang belum termuat tidak memberi hak apa pun", () => {
    expect(buildAccess(undefined, "all").can("projects")).toBe(false);
    expect(buildAccess(null, undefined).can("projects")).toBe(false);
  });
});
