import type { User } from "./types";

type WithRoles = Pick<User, "role" | "roles">;

/** Semua nama role seseorang. Data tanpa daftar `roles` hanya punya role utama. */
export function roleNamesOf(user: WithRoles | null | undefined): string[] {
  if (user?.roles?.length) return user.roles.map((r) => r.role_name);
  return user?.role ? [user.role.role_name] : [];
}

/** True bila orang itu punya role tersebut, sebagai role utama atau tambahan. */
export const hasRole = (user: WithRoles | null | undefined, name: string): boolean => roleNamesOf(user).includes(name);
