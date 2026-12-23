// Hak dan cakupan lima role bawaan, disalin dari defaultGrants dan systemRoles di BE (internal/database/rbac.go).
// Dipakai tes untuk membuktikan aturan berbasis hak memberi hasil yang sama dengan role bawaan.
import type { RoleMenuPermission, User } from "@/shared/api/schemas";
import { buildAccess, type Access, type DataScope } from "@/shared/lib/access";

export const BUILT_IN_ROLES = ["super_admin", "tech_lead", "project_manager", "pentester", "technical_writer"] as const;
export type BuiltInRole = (typeof BUILT_IN_ROLES)[number];

/** Urutan seed BE; role_id tiap role bawaan di database tes. */
export const ROLE_IDS: Record<BuiltInRole, number> = {
  super_admin: 1,
  tech_lead: 2,
  project_manager: 3,
  pentester: 4,
  technical_writer: 5,
};

export const SCOPES: Record<BuiltInRole, DataScope> = {
  super_admin: "all",
  tech_lead: "all",
  project_manager: "own_pm",
  pentester: "assigned",
  technical_writer: "assigned",
};

// R read, C create, U update, D delete, A approve, P print. Kolom: super_admin, tech_lead, PM, pentester, writer.
const GRANTS: Record<string, [string, string, string, string, string]> = {
  dashboard: ["R", "R", "R", "R", "R"],
  dashboard_exposure: ["", "R", "", "", ""],
  projects: ["", "RCUDA", "RU", "R", "R"],
  project_stages: ["", "", "U", "", ""],
  assets: ["", "R", "RCUD", "R", "R"],
  schedule: ["", "RU", "RCUD", "R", "R"],
  findings: ["", "RUD", "R", "RCUDA", "RUA"],
  finding_code: ["", "", "", "", "U"],
  report: ["", "RCP", "RCAP", "RCUP", "RCUAP"],
  report_all: ["", "", "", "", "U"],
  reports: ["", "", "R", "", "R"],
  resources: ["", "R", "", "", ""],
  calendar: ["", "R", "R", "R", ""],
  holidays: ["", "RCD", "R", "R", "R"],
  leaves: ["", "RCD", "RCD", "RCD", "RCD"],
  leaves_all: ["", "U", "", "", ""],
  catalog: ["", "RCUDA", "R", "RC", "R"],
  users: ["RCUD", "", "", "", ""],
  roles: ["RCUD", "", "", "", ""],
};

export function permissionsFor(role: BuiltInRole): RoleMenuPermission[] {
  const idx = BUILT_IN_ROLES.indexOf(role);
  return Object.entries(GRANTS).map(([menu_key, letters]) => {
    const letter = letters[idx] ?? "";
    return {
      menu_key,
      menu_name: menu_key,
      can_read: letter.includes("R"),
      can_create: letter.includes("C"),
      can_update: letter.includes("U"),
      can_delete: letter.includes("D"),
      can_approve: letter.includes("A"),
      can_print: letter.includes("P"),
    };
  });
}

export const accessFor = (role: BuiltInRole): Access => buildAccess(permissionsFor(role), SCOPES[role]);

/** Pengguna sesi untuk satu role bawaan, lengkap dengan hak dan cakupan seperti yang dikirim BE saat login. */
export const sessionUserFor = (role: BuiltInRole, sysUserId = 1): User => ({
  sys_user_id: sysUserId,
  username: role,
  email: `${role}@vapt.local`,
  role_id: ROLE_IDS[role],
  role: { role_id: ROLE_IDS[role], role_name: role, data_scope: SCOPES[role] },
  permissions: permissionsFor(role),
});
