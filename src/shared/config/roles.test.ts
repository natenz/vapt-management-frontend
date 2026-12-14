import { describe, expect, it } from "vitest";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { homePath, navFor, navForPermissions } from "./roles";

const labels = (role: string) => navFor(role).map((i) => i.label);

const perm = (menu_key: string, can_read: boolean): RoleMenuPermission => ({
  menu_key,
  menu_name: menu_key,
  can_read,
  can_create: false,
  can_update: false,
  can_delete: false,
  can_approve: false,
  can_print: false,
});

/** Hak tech_lead sesuai defaultGrants BE (internal/database/rbac.go), dipakai berulang di bawah. */
const techLeadPermissions: RoleMenuPermission[] = [
  perm("dashboard", true),
  perm("projects", true),
  perm("resources", true),
  perm("calendar", true),
  perm("catalog", true),
  perm("users", false),
  perm("roles", false),
];

describe("navFor: menu Kalender", () => {
  it("muncul untuk tech lead, PM, dan pentester, tepat setelah Resource bila ada", () => {
    for (const role of ["tech_lead", "project_manager", "pentester"]) {
      expect(labels(role), role).toContain("Calendar");
    }
    const tl = labels("tech_lead");
    expect(tl.indexOf("Calendar")).toBe(tl.indexOf("Resource") + 1);
    expect(navFor("pentester").find((i) => i.label === "Calendar")?.to).toBe("/calendar");
  });

  it("tidak muncul untuk technical writer", () => {
    expect(labels("technical_writer")).not.toContain("Calendar");
  });
});

describe("navFor: Super Admin", () => {
  it("hanya mengurus user dan hak akses", () => {
    expect(labels("super_admin")).toEqual(["Dashboard", "Manage Users", "Role Permissions", "My Account"]);
  });

  it("menu role lain tidak ikut hilang", () => {
    expect(labels("tech_lead")).toEqual(["Dashboard", "Projects", "Resource", "Calendar", "Catalog", "My Account"]);
    expect(labels("project_manager")).toEqual(["Dashboard", "Projects", "Calendar", "Reports", "Catalog", "My Account"]);
    expect(labels("pentester")).toEqual(["Dashboard", "Projects", "Calendar", "Catalog", "My Account"]);
    expect(labels("technical_writer")).toEqual(["Dashboard", "Projects", "Reports", "Catalog", "My Account"]);
  });
});

describe("navForPermissions: menu ikut hak akses dari API, bukan nama role", () => {
  it("tiap menu ikut can_read di sys_menus, termasuk Dashboard", () => {
    const labelsOf = (permissions: RoleMenuPermission[]) =>
      navForPermissions("tech_lead", permissions).map((i) => i.label);
    expect(labelsOf(techLeadPermissions)).toEqual(["Dashboard", "Projects", "Resource", "Calendar", "Catalog", "My Account"]);

    // Role yang sama, tapi haknya dicabut: menu yang terkait ikut hilang.
    const noResource = techLeadPermissions.map((p) => (p.menu_key === "resources" ? { ...p, can_read: false } : p));
    expect(labelsOf(noResource)).not.toContain("Resource");

    const noDashboard = techLeadPermissions.map((p) => (p.menu_key === "dashboard" ? { ...p, can_read: false } : p));
    expect(labelsOf(noDashboard)).toEqual(["Projects", "Resource", "Calendar", "Catalog", "My Account"]);
  });

  it("Reports ikut centang Reports page, untuk role apa pun", () => {
    const labelsOf = (role: string, permissions: RoleMenuPermission[]) => navForPermissions(role, permissions).map((i) => i.label);
    for (const role of ["project_manager", "technical_writer", "tech_lead", "Auditor"]) {
      expect(labelsOf(role, [perm("reports", true)]), role).toContain("Reports");
      expect(labelsOf(role, [perm("reports", false)]), role).not.toContain("Reports");
    }
    // Hak report hanya mengatur tab Report di dalam proyek.
    expect(labelsOf("project_manager", [perm("report", true)])).not.toContain("Reports");
  });

  it("tanpa hak apa pun tinggal My Account", () => {
    expect(navForPermissions("tech_lead", []).map((i) => i.label)).toEqual(["My Account"]);
  });

  it("role buatan Super Admin (bukan bawaan) dapat menu dari haknya, plus My Account", () => {
    const labelsOf = (permissions: RoleMenuPermission[]) => navForPermissions("Auditor", permissions).map((i) => i.label);
    expect(labelsOf([perm("dashboard", true), perm("projects", true), perm("catalog", true)])).toEqual(["Dashboard", "Projects", "Catalog", "My Account"]);
    expect(labelsOf([perm("projects", true)])).toEqual(["Projects", "My Account"]);
    // Tanpa nama role sama sekali (sesi belum termuat) tidak ada menu.
    expect(navForPermissions(undefined, [perm("projects", true)])).toEqual([]);
  });
});

describe("homePath: halaman pertama yang boleh dibuka", () => {
  it("Dashboard kalau boleh, kalau tidak menu pertama yang boleh, terakhir My Account", () => {
    expect(homePath("tech_lead", techLeadPermissions)).toBe("/dashboard");
    expect(homePath("tech_lead", [perm("dashboard", false), perm("projects", true)])).toBe("/projects");
    expect(homePath("tech_lead", [])).toBe("/account");
  });
});

describe("navForPermissions: menu tambahan Super Admin", () => {
  const added = (can_read: boolean, menu_url?: string): RoleMenuPermission => ({
    ...perm("custom_audit_log", can_read),
    menu_name: "Audit Log",
    menu_url,
  });

  it("masuk sidebar sebelum menu akun kalau role boleh melihat dan menunya punya halaman", () => {
    const items = navForPermissions("tech_lead", [perm("dashboard", true), added(true, "/audit-log")]);
    expect(items.map((i) => i.label)).toEqual(["Dashboard", "Audit Log", "My Account"]);
    expect(items[1]).toMatchObject({ to: "/audit-log", section: "operasi", menuKey: "custom_audit_log" });
  });

  it("tanpa centang read atau tanpa halaman tidak tampil", () => {
    const labelsOf = (permission: RoleMenuPermission) => navForPermissions("tech_lead", [permission]).map((i) => i.label);
    expect(labelsOf(added(false, "/audit-log"))).toEqual(["My Account"]);
    expect(labelsOf(added(true))).toEqual(["My Account"]);
  });
});
