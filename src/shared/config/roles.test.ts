import { describe, expect, it } from "vitest";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { navFor, navForPermissions } from "./roles";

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
  it("menu yang punya padanan di sys_menus (projects, resources, calendar, catalog, users, roles) ikut can_read", () => {
    const labelsOf = (permissions: RoleMenuPermission[]) =>
      navForPermissions("tech_lead", permissions).map((i) => i.label);
    expect(labelsOf(techLeadPermissions)).toEqual(["Dashboard", "Projects", "Resource", "Calendar", "Catalog", "My Account"]);

    // Role yang sama, tapi haknya dicabut: menu yang terkait ikut hilang.
    const noResource = techLeadPermissions.map((p) => (p.menu_key === "resources" ? { ...p, can_read: false } : p));
    expect(labelsOf(noResource)).not.toContain("Resource");
  });

  it("Dashboard, Reports, dan My Account tetap berdasar role: sys_menus belum punya baris untuk itu", () => {
    // Reports (menu `report`) cuma ada sebagai tab di dalam proyek, belum punya baris sys_menus sendiri,
    // jadi menu sidebarnya tetap mengikuti role, bukan can_read pada "report".
    expect(navForPermissions("project_manager", []).map((i) => i.label)).toContain("Reports");
    expect(navForPermissions("tech_lead", []).map((i) => i.label)).not.toContain("Reports");
    expect(navForPermissions("tech_lead", []).map((i) => i.label)).toEqual(["Dashboard", "My Account"]);
  });

  it("role buatan Super Admin (bukan bawaan) dapat menu dari haknya, plus Dashboard dan My Account", () => {
    const labelsOf = (permissions: RoleMenuPermission[]) => navForPermissions("Auditor", permissions).map((i) => i.label);
    expect(labelsOf([perm("projects", true), perm("catalog", true)])).toEqual(["Dashboard", "Projects", "Catalog", "My Account"]);
    // Reports tidak punya baris sys_menus: hanya role bawaan Technical Writer dan PM yang melihatnya.
    expect(labelsOf([perm("projects", true)])).not.toContain("Reports");
    expect(labelsOf([])).toEqual(["Dashboard", "My Account"]);
    // Tanpa nama role sama sekali (sesi belum termuat) tidak ada menu.
    expect(navForPermissions(undefined, [perm("projects", true)])).toEqual([]);
  });
});
