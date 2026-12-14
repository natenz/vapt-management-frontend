import { z } from "zod";
import { userSchema, type User } from "@/shared/api/schemas";
import { DATA_SCOPES, type DataScope } from "@/shared/lib/access";

export { userSchema };
export type { User };

export const roleSchema = z.object({
  role_id: z.number(),
  role_name: z.string(),
});
export type Role = z.infer<typeof roleSchema>;

export const profileSchema = z.object({
  user_id: z.number(),
  full_name: z.string(),
  phone_number: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
});
export type Profile = z.infer<typeof profileSchema>;

export { DATA_SCOPES, type DataScope };

export const roleDetailSchema = z.object({
  role_id: z.number(),
  role_name: z.string(),
  permissions: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  /** Proyek mana yang bisa dijangkau role ini. */
  data_scope: z.string().optional().nullable(),
  /** Role bawaan: nama dan cakupannya terkunci, tidak bisa dihapus. */
  is_system: z.boolean().optional().nullable(),
  user_count: z.number().optional().nullable(),
});
export type RoleDetail = z.infer<typeof roleDetailSchema>;

/** Satu endpoint yang dibuka sebuah hak (GET /permission-routes); path-nya di bawah /api/v1. */
export const permissionRouteSchema = z.object({
  method: z.string(),
  path: z.string(),
  menu_key: z.string(),
  action: z.string(),
});
export type PermissionRoute = z.infer<typeof permissionRouteSchema>;

/** Menu beserta route-nya (GET /menus). `built_in` = bawaan aplikasi, tidak bisa diubah atau dihapus. */
export const menuItemSchema = z.object({
  menu_key: z.string(),
  menu_name: z.string(),
  menu_url: z.string().optional().nullable(),
  built_in: z.boolean(),
  routes: z.array(permissionRouteSchema),
});
export type MenuItem = z.infer<typeof menuItemSchema>;

/** Endpoint server yang belum punya menu (GET /server-routes). */
export const serverRouteSchema = z.object({ method: z.string(), path: z.string() });
export type ServerRoute = z.infer<typeof serverRouteSchema>;

export type CreateMenuInput = {
  name: string;
  url?: string;
  routes: { method: string; path: string; action: string }[];
};

export type CreateRoleInput = {
  role_name: string;
  description?: string;
  data_scope: DataScope;
  /** Mulai dengan hak role ini; kosongkan untuk mulai tanpa hak apa pun. */
  copy_from_role_id?: number;
};

export type UpdateRoleInput = { role_name?: string; description?: string; data_scope?: DataScope };

/** Hak satu menu yang dikirim ke PUT /roles/:id/permissions. */
export type RolePermissionInput = {
  menu_key: string;
  can_read: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
  can_approve: boolean;
  can_print: boolean;
};

export type CreateUserInput = {
  username: string;
  email: string;
  password: string;
  /** Role default. */
  role_id: number;
  /** Semua role orangnya, termasuk role_id; kosongkan kalau cuma satu. */
  role_ids?: number[];
  full_name: string;
  phone_number?: string;
  department?: string;
};

export type UpdateUserInput = {
  username?: string;
  email?: string;
  password?: string;
  role_id?: number;
  full_name?: string;
  phone_number?: string;
  department?: string;
};
