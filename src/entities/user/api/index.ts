import { z } from "zod";
import { apiRequest } from "@/shared/api";
import { roleMenuPermissionSchema } from "@/shared/api/schemas";
import {
  userSchema,
  roleDetailSchema,
  permissionRouteSchema,
  menuItemSchema,
  serverRouteSchema,
  type CreateMenuInput,
  type CreateRoleInput,
  type CreateUserInput,
  type RolePermissionInput,
  type UpdateRoleInput,
  type UpdateUserInput,
} from "../model/types";

export const listUsers = async (q: { role?: string; search?: string; limit?: number } = {}) =>
  (await apiRequest("/users", { method: "GET", query: { limit: 100, ...q } }, z.array(userSchema))).data;

export const getUser = async (id: number) =>
  (await apiRequest(`/users/${id}`, { method: "GET" }, userSchema)).data;

export const createUser = async (body: CreateUserInput) =>
  (await apiRequest("/users", { method: "POST", body }, userSchema)).data;

export const updateUser = async (id: number, body: UpdateUserInput) =>
  (await apiRequest(`/users/${id}`, { method: "PUT", body }, userSchema)).data;

export const deleteUser = async (id: number) =>
  (await apiRequest(`/users/${id}`, { method: "DELETE" }, z.unknown().optional())).data;

export const listRoles = async () =>
  (await apiRequest("/roles", { method: "GET" }, z.array(roleDetailSchema))).data;

export const getRolePermissions = async (roleId: number) =>
  (await apiRequest(`/roles/${roleId}/permissions`, { method: "GET" }, z.array(roleMenuPermissionSchema))).data;

/** Ganti semua role seseorang; role default dipakai saat masuk. */
export const setUserRoles = async (userId: number, body: { role_ids: number[]; default_role_id: number }) =>
  (await apiRequest(`/users/${userId}/roles`, { method: "PUT", body }, userSchema)).data;

export const listPermissionRoutes = async () =>
  (await apiRequest("/permission-routes", { method: "GET" }, z.array(permissionRouteSchema))).data;

export const createRole = async (body: CreateRoleInput) =>
  (await apiRequest("/roles", { method: "POST", body }, roleDetailSchema)).data;

export const updateRole = async (roleId: number, body: UpdateRoleInput) =>
  (await apiRequest(`/roles/${roleId}`, { method: "PUT", body }, roleDetailSchema)).data;

export const deleteRole = async (roleId: number) =>
  (await apiRequest(`/roles/${roleId}`, { method: "DELETE" }, z.unknown().optional())).data;

/** Menetapkan hak pada menu yang dikirim; menu yang tidak dikirim tetap. */
export const setRolePermissions = async (roleId: number, permissions: RolePermissionInput[]) =>
  (await apiRequest(`/roles/${roleId}/permissions`, { method: "PUT", body: { permissions } }, z.array(roleMenuPermissionSchema))).data;

export const listMenus = async () => (await apiRequest("/menus", { method: "GET" }, z.array(menuItemSchema))).data;

export const listServerRoutes = async () =>
  (await apiRequest("/server-routes", { method: "GET" }, z.array(serverRouteSchema))).data;

export const createMenu = async (body: CreateMenuInput) =>
  (await apiRequest("/menus", { method: "POST", body }, menuItemSchema)).data;

export const deleteMenu = async (menuKey: string) =>
  (await apiRequest(`/menus/${menuKey}`, { method: "DELETE" }, z.unknown().optional())).data;
