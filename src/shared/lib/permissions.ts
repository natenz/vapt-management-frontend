import type { RoleMenuPermission } from "@/shared/api/schemas";

export type PermissionAction = "can_read" | "can_create" | "can_update" | "can_delete" | "can_approve" | "can_print";

/** Apakah daftar hak role (GET /roles/:id/permissions, atau User.permissions) mengizinkan aksi ini di menu ini. */
export function hasPermission(
  permissions: RoleMenuPermission[] | null | undefined,
  menuKey: string,
  action: PermissionAction = "can_read",
): boolean {
  return permissions?.some((p) => p.menu_key === menuKey && p[action]) ?? false;
}
