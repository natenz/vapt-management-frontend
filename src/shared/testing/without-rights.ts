import type { User } from "@/shared/api/schemas";
import type { PermissionAction } from "@/shared/lib/permissions";

/** Salinan user sesi dengan hak tertentu dimatikan, seperti saat Super Admin menghapus centangnya. */
export const withoutRights = (user: User, menuKey: string, ...actions: PermissionAction[]): User => ({
  ...user,
  permissions: user.permissions!.map((p) =>
    p.menu_key === menuKey ? { ...p, ...Object.fromEntries(actions.map((a) => [a, false])) } : p,
  ),
});
