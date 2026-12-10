import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  ClipboardCheck,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Lock,
  UserCog,
  Users,
  UsersRound,
} from "lucide-react";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { hasPermission, type PermissionAction } from "@/shared/lib/permissions";

export const ROLES = [
  "super_admin",
  "tech_lead",
  "project_manager",
  "pentester",
  "technical_writer",
] as const;
export type RoleName = (typeof ROLES)[number];

export const ROLE_LABEL: Record<RoleName, string> = {
  super_admin: "Superadmin",
  tech_lead: "Tech Lead",
  project_manager: "Project Manager",
  pentester: "Pentester",
  technical_writer: "Tech Writer",
};

/** Nama role untuk ditampilkan; role di luar bawaan ditampilkan apa adanya. */
export function roleLabel(name: string | null | undefined): string {
  return ROLES.some((r) => r === name) ? ROLE_LABEL[name as RoleName] : (name ?? "User");
}

export type NavSection = "operasi" | "akun";

export type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Dipakai navFor() dan sebagai cadangan navForPermissions() saat hak akses belum termuat. */
  roles: readonly RoleName[];
  /**
   * Kunci menu di sys_menus (BE). Diisi kalau menu ini punya padanan di tabel hak akses, supaya
   * navForPermissions() mengikuti can_read dari API, bukan nama role. Kosongkan untuk menu yang belum
   * punya baris sys_menus sendiri (Reports) atau yang memang selalu kelihatan (Dashboard, My Account).
   */
  menuKey?: string;
  action?: PermissionAction;
  section: NavSection;
};

const ALL: readonly RoleName[] = ROLES;

/** Role yang mengerjakan proyek. Super Admin hanya mengurus user dan hak akses (keputusan 10 Des 2026). */
export const WORK_ROLES: readonly RoleName[] = ["tech_lead", "project_manager", "pentester", "technical_writer"];

// Menu per role. Mengikuti mockup Figma "VAPT Command Center" dan aturan akses di BE.
export const NAV: readonly NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, roles: ALL, section: "operasi" },
  { label: "Project", to: "/projects", icon: FolderKanban, roles: WORK_ROLES, menuKey: "projects", section: "operasi" },
  { label: "Resource", to: "/resources", icon: Users, roles: ["tech_lead"], menuKey: "resources", section: "operasi" },
  {
    label: "Calendar",
    to: "/calendar",
    icon: CalendarDays,
    roles: ["tech_lead", "project_manager", "pentester"],
    menuKey: "calendar",
    section: "operasi",
  },
  // Reports index belum punya baris sys_menus sendiri (cuma tab "report" di dalam proyek): tetap berdasar role.
  { label: "Reports", to: "/reports", icon: ClipboardCheck, roles: ["technical_writer", "project_manager"], section: "operasi" },
  { label: "Catalog", to: "/catalog", icon: FileText, roles: WORK_ROLES, menuKey: "catalog", section: "operasi" },
  { label: "Manage Users", to: "/users", icon: UsersRound, roles: ["super_admin"], menuKey: "users", section: "akun" },
  { label: "Role Permissions", to: "/roles", icon: Lock, roles: ["super_admin"], menuKey: "roles", section: "akun" },
  { label: "My Account", to: "/account", icon: UserCog, roles: ALL, section: "akun" },
];

export function isRole(name: string | undefined | null): name is RoleName {
  return ALL.some((r) => r === name);
}

/** "Project" dipanggil "Projects" buat role yang kerja di proyek, termasuk role buatan Super Admin. */
function relabelProjects(item: NavItem, role: string): NavItem {
  return role !== "super_admin" && item.to === "/projects" ? { ...item, label: "Projects" } : item;
}

/** Menu dari nama role saja. Dipakai sebagai cadangan di navForPermissions() selagi hak akses belum termuat. */
export function navFor(role: string | undefined) {
  if (!isRole(role)) return [];
  return NAV.filter((i) => i.roles.includes(role)).map((item) => relabelProjects(item, role));
}

/**
 * Menu dari hak akses role yang sedang aktif (User.permissions dari login dan /auth/me), bukan dari nama role.
 * Menu tanpa `menuKey`: Dashboard dan My Account kelihatan untuk siapa pun; Reports tetap mengikuti `roles`
 * (lihat komentar di NavItem), jadi role buatan Super Admin tidak mendapatkannya.
 */
export function navForPermissions(role: string | undefined, permissions: RoleMenuPermission[] | null | undefined) {
  if (!role) return [];
  return NAV.filter((i) => {
    if (i.menuKey) return hasPermission(permissions, i.menuKey, i.action ?? "can_read");
    return i.roles === ALL || (isRole(role) && i.roles.includes(role));
  }).map((item) => relabelProjects(item, role));
}
