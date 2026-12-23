import type { RoleDetail } from "@/entities/user";
import type { PermissionAction } from "@/shared/lib/permissions";

export const ACTIONS: { key: PermissionAction; word: string; letter: string }[] = [
  { key: "can_read", word: "read", letter: "R" },
  { key: "can_create", word: "create", letter: "C" },
  { key: "can_update", word: "update", letter: "U" },
  { key: "can_delete", word: "delete", letter: "D" },
  { key: "can_approve", word: "approve", letter: "A" },
  { key: "can_print", word: "print", letter: "P" },
];

// Kelompok menu di tabel; menu baru yang belum terdaftar di sini masuk ke "Other".
export const MENU_GROUPS: { label: string; keys: string[] }[] = [
  { label: "Work", keys: ["dashboard", "dashboard_exposure", "projects", "project_stages", "assets", "schedule", "findings", "finding_code", "report", "report_all", "reports"] },
  { label: "Planning", keys: ["resources", "calendar", "holidays", "leaves", "leaves_all"] },
  { label: "Library", keys: ["catalog"] },
  { label: "Administration", keys: ["users", "roles"] },
];

// Hanya Super Admin yang mengurus user dan hak akses (keputusan user, 10 Des 2026): role lain tidak bisa diberi hak
// di Users dan Role Permissions, dan Super Admin tidak mengurus proyek. BE menolak kalau dilanggar.
const ADMIN_MENUS = ["users", "roles"];
const SUPER_ADMIN_MENUS = ["dashboard", ...ADMIN_MENUS];

export const isBlocked = (role: RoleDetail, menuKey: string) =>
  role.role_name === "super_admin" ? !SUPER_ADMIN_MENUS.includes(menuKey) : ADMIN_MENUS.includes(menuKey);

/** Hak yang menjaga Super Admin tetap bisa mengurus akses; BE menolak kalau dicabut. */
const LOCKED_FOR_SUPER_ADMIN: Record<string, PermissionAction[]> = {
  users: ["can_read"],
  roles: ["can_read", "can_update"],
};

export const isLocked = (role: RoleDetail, menuKey: string, action: PermissionAction) =>
  role.role_name === "super_admin" && (LOCKED_FOR_SUPER_ADMIN[menuKey]?.includes(action) ?? false);

/** Keterangan singkat tiap hak, "menu.aksi". */
export const ACTION_HINTS: Record<string, string> = {
  "dashboard.read": "Open the dashboard",
  "dashboard_exposure.read": "Total open findings card",
  "projects.read": "List and open projects",
  "projects.create": "Create a project",
  "projects.update": "Edit a project",
  "projects.delete": "Delete a project, at any stage",
  "projects.approve": "Kick off, change the PM",
  "project_stages.update": "Move a project to the next stage",
  "assets.read": "See assets",
  "assets.create": "Add an asset",
  "assets.update": "Edit an asset",
  "assets.delete": "Delete an asset",
  "schedule.read": "See team and timeline",
  "schedule.create": "Add members, assign pentesters",
  "schedule.update": "Change mandays and stage dates",
  "schedule.delete": "Remove members or assignments",
  "findings.read": "See findings and evidence",
  "findings.create": "Record a finding, upload evidence",
  "findings.update": "Edit a finding",
  "findings.delete": "Delete a finding or evidence",
  "findings.approve": "Change finding status",
  "finding_code.update": "Type a finding code by hand",
  "report.read": "Open the report and its comments",
  "report.create": "Comment on the report and reply",
  "report.update": "Open the report editor and edit their own findings there",
  "report.approve": "Send the report to the next stage",
  "report.print": "Preview and download the report",
  "report_all.update": "Edit every part of the report, add findings and screenshots",
  "reports.read": "Open the Reports page (needs Projects read)",
  "resources.read": "Open the Resource page (workload needs Projects read)",
  "calendar.read": "Open the calendar",
  "holidays.read": "See holidays",
  "holidays.create": "Add a holiday",
  "holidays.delete": "Delete a holiday",
  "leaves.read": "See leave (their own, or everyone's)",
  "leaves.create": "Record their own leave",
  "leaves.delete": "Remove their own leave",
  "leaves_all.update": "Record and remove anyone's leave, and see the reasons",
  "catalog.read": "See the catalog, CWE, and CVE",
  "catalog.create": "Add or propose an entry, add a CVE",
  "catalog.update": "Edit entries, import CSV, sync CWE",
  "catalog.delete": "Delete an entry or a CVE",
  "catalog.approve": "Approve or reject proposals",
  "users.read": "See users",
  "users.create": "Add a user",
  "users.update": "Edit a user and their roles",
  "users.delete": "Delete a user",
  "roles.read": "See this page",
  "roles.create": "Create a role",
  "roles.update": "Change permissions",
  "roles.delete": "Delete a custom role",
};
