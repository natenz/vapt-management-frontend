import type { PermissionAction } from "@/shared/lib/permissions";

const READ: PermissionAction[] = ["can_read"];
const CRUD: PermissionAction[] = ["can_read", "can_create", "can_update", "can_delete"];

// Aksi yang benar-benar dicek BE di tiap menu (defaultRoutes di internal/database/rbac.go dan actor.Can di
// service). Mencentang yang lain tidak ada efeknya, jadi kotaknya diblokir. Tambahkan di sini kalau BE mulai
// memakai aksi baru.
const MENU_ACTIONS: Record<string, PermissionAction[]> = {
  dashboard: READ,
  dashboard_exposure: READ,
  projects: [...CRUD, "can_approve"],
  project_stages: ["can_update"],
  assets: CRUD,
  schedule: CRUD,
  findings: [...CRUD, "can_approve"],
  finding_code: ["can_update"],
  report: ["can_read", "can_create", "can_update", "can_approve", "can_print"],
  report_all: ["can_update"],
  reports: READ,
  resources: READ,
  calendar: READ,
  holidays: ["can_read", "can_create", "can_delete"],
  leaves: ["can_read", "can_create", "can_delete"],
  leaves_all: ["can_update"],
  catalog: [...CRUD, "can_approve"],
  users: CRUD,
  roles: CRUD,
};

/** Menu yang belum terdaftar di sini tidak diblokir. */
export const menuHasAction = (menuKey: string, action: PermissionAction) => MENU_ACTIONS[menuKey]?.includes(action) ?? true;
