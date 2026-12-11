import { useMemo } from "react";
import { buildAccess, type Access } from "@/shared/lib/access";
import { useSession } from "./store";

/** Hak dan cakupan proyek role yang sedang aktif, dari sesi (diisi BE saat login dan /auth/me). */
export function useAccess(): Access {
  const permissions = useSession((s) => s.user?.permissions);
  const scope = useSession((s) => s.user?.role?.data_scope);
  return useMemo(() => buildAccess(permissions, scope), [permissions, scope]);
}
