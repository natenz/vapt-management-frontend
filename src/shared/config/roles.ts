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
  roles: readonly RoleName[];
  section: NavSection;
};

const ALL: readonly RoleName[] = ROLES;

// Menu per role. Mengikuti mockup Figma "VAPT Command Center" dan aturan akses di BE.
export const NAV: readonly NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, roles: ALL, section: "operasi" },
  { label: "Project", to: "/projects", icon: FolderKanban, roles: ALL, section: "operasi" },
  { label: "Resource", to: "/resources", icon: Users, roles: ["super_admin", "tech_lead"], section: "operasi" },
  { label: "Calendar", to: "/calendar", icon: CalendarDays, roles: ["super_admin", "tech_lead", "project_manager", "pentester"], section: "operasi" },
  { label: "Reports", to: "/reports", icon: ClipboardCheck, roles: ["technical_writer", "project_manager"], section: "operasi" },
  { label: "Catalog", to: "/catalog", icon: FileText, roles: ALL, section: "operasi" },
  { label: "Manage Users", to: "/users", icon: UsersRound, roles: ["super_admin"], section: "akun" },
  { label: "My Account", to: "/account", icon: UserCog, roles: ALL, section: "akun" },
  { label: "Role Permissions", to: "/roles", icon: Lock, roles: ["super_admin"], section: "akun" },
];

export function isRole(name: string | undefined | null): name is RoleName {
  return ALL.some((r) => r === name);
}

export function navFor(role: string | undefined) {
  if (!isRole(role)) return [];

  return NAV.filter((i) => i.roles.includes(role)).map((item) =>
    (role === "tech_lead" || role === "project_manager" || role === "pentester" || role === "technical_writer") && item.to === "/projects"
      ? { ...item, label: "Projects" }
      : item,
  );
}
