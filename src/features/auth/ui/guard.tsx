import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { isExpired, useSession } from "@/entities/session";
import { homePath } from "@/shared/config/roles";
import { hasPermission, type PermissionAction } from "@/shared/lib/permissions";
import { Alert } from "@/shared/ui/alert";

export function RequireAuth({
  children,
  menu,
  action = "can_read",
}: {
  children: ReactNode;
  /** Kunci menu di sys_menus (lihat NavItem.menuKey di shared/config/roles). Kosongkan untuk rute yang
   * cuma butuh login (misal /account): siapa pun yang sudah masuk boleh membukanya. */
  menu?: string;
  action?: PermissionAction;
}) {
  const { token, expiresAt, user, signedOut } = useSession();
  const location = useLocation();
  if (!token || !user || isExpired(expiresAt)) {
    // Sesi habis: ingat halaman ini. Keluar sengaja: jangan, supaya login berikutnya ke dashboard.
    return <Navigate to="/login" replace state={signedOut ? null : { from: location.pathname }} />;
  }
  // permissions diisi backend saat login/me (lihat shared/api/schemas.ts): tidak perlu query terpisah.
  if (menu && !hasPermission(user.permissions, menu, action)) {
    // Dashboard adalah tujuan setelah login: kalau dimatikan, antar ke menu pertama yang boleh.
    if (menu === "dashboard") return <Navigate to={homePath(user.role?.role_name, user.permissions)} replace />;
    return (
      <div className="p-6">
        <Alert tone="warning" title="You do not have access to this page">
          Your account does not have access to this page.
        </Alert>
      </div>
    );
  }
  return children;
}

export function RequireGuest({ children }: { children: ReactNode }) {
  const { token, expiresAt } = useSession();
  return token && !isExpired(expiresAt) ? <Navigate to="/dashboard" replace /> : children;
}
