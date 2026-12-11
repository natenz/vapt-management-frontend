import type { RoleMenuPermission } from "@/shared/api/schemas";
import { hasPermission, type PermissionAction } from "./permissions";

/** Proyek mana yang dijangkau sebuah role (ms_roles.data_scope di BE). */
export const DATA_SCOPES = ["assigned", "own_pm", "all"] as const;
export type DataScope = (typeof DATA_SCOPES)[number];

/** Apa yang boleh dilakukan role yang sedang aktif: hak per menu dan cakupan proyeknya. */
export type Access = {
  scope: DataScope | undefined;
  can: (menu: string, action?: PermissionAction) => boolean;
};

export function buildAccess(permissions: RoleMenuPermission[] | null | undefined, scope: string | null | undefined): Access {
  return {
    scope: DATA_SCOPES.find((s) => s === scope),
    can: (menu, action = "can_read") => hasPermission(permissions, menu, action),
  };
}
