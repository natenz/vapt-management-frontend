import { loginResultSchema } from "@/entities/session";
import { apiRequest } from "@/shared/api";

/** Sesi baru untuk akun yang sama, bekerja sebagai role lain miliknya. */
export const switchRole = async (roleId: number) =>
  (await apiRequest("/auth/switch-role", { method: "POST", body: { role_id: roleId } }, loginResultSchema)).data;
