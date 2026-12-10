import { describe, expect, it } from "vitest";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { hasPermission } from "./permissions";

const row = (menu_key: string, over: Partial<RoleMenuPermission> = {}): RoleMenuPermission => ({
  menu_key,
  menu_name: menu_key,
  can_read: false,
  can_create: false,
  can_update: false,
  can_delete: false,
  can_approve: false,
  can_print: false,
  ...over,
});

describe("hasPermission", () => {
  it("true kalau menu dan aksinya diizinkan", () => {
    expect(hasPermission([row("projects", { can_read: true })], "projects")).toBe(true);
  });

  it("false kalau menunya ada tapi aksi yang ditanya tidak diizinkan", () => {
    expect(hasPermission([row("projects", { can_read: true })], "projects", "can_create")).toBe(false);
  });

  it("false kalau menunya tidak ada di daftar", () => {
    expect(hasPermission([row("projects", { can_read: true })], "catalog")).toBe(false);
  });

  it("false kalau daftar izinnya belum termuat", () => {
    expect(hasPermission(undefined, "projects")).toBe(false);
  });

  it("defaultnya mengecek can_read", () => {
    expect(hasPermission([row("projects", { can_create: true })], "projects")).toBe(false);
  });
});
