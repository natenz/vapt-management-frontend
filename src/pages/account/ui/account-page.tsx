import { useQuery } from "@tanstack/react-query";
import { User as UserIcon } from "lucide-react";
import { useAccess, useSession } from "@/entities/session";
import type { User } from "@/entities/user";
import { me } from "@/features/auth";
import { ROLE_LABEL, isRole, type RoleName } from "@/shared/config/roles";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Card } from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { ChangePasswordDialog } from "./change-password-dialog";
import { EditProfileDialog } from "./edit-profile-dialog";

export function AccountPage() {
  const sessionUser = useSession((s) => s.user);

  // Ambil data profil terbaru dari /auth/me
  const { data: meUser, isLoading: isMeLoading } = useQuery<User>({
    queryKey: ["auth", "me"],
    queryFn: me,
  });

  const currentUser = meUser ?? sessionUser;
  // Mengubah profil memakai PUT /users/:id, jadi mengikuti hak ubah user.
  const canEditProfile = useAccess().can("users", "can_update");

  const roleName = currentUser?.role?.role_name as RoleName | undefined;
  const roleLabel = roleName && isRole(roleName) ? ROLE_LABEL[roleName] : (currentUser?.role?.role_name ?? "User");

  const fullName = currentUser?.profile?.full_name ?? currentUser?.username ?? "User";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const details = [
    ["Full Name", fullName],
    ["Username", currentUser?.username],
    ["Email", currentUser?.email],
    ["Department / Division", currentUser?.profile?.department],
    ["Phone Number", currentUser?.profile?.phone_number],
  ] as const;

  if (isMeLoading && !currentUser) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="My Account" description="Loading account information..." />
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="My Account"
        description="Manage your profile and change your password."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Kolom Kiri: Informasi Profil */}
        <Card className="flex flex-col gap-6 lg:col-span-7">
          <div className="flex items-start justify-between border-b border-border pb-6">
            <div className="flex items-center gap-4">
              <Avatar size="lg" className="size-16 shrink-0 text-title-lg">
                <AvatarFallback>{initials || "US"}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col min-w-0">
                <h2 className="truncate text-title-md text-ink">{fullName}</h2>
                <p className="truncate text-body-sm text-ink-muted">@{currentUser?.username}</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="inline-flex items-center rounded-sm border border-border bg-surface-subtle px-2.5 py-0.5 text-caption font-medium text-ink">
                    {roleLabel}
                  </span>
                  {currentUser?.profile?.department ? (
                    <span className="truncate text-caption text-ink-secondary">
                      · {currentUser.profile.department}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <UserIcon className="size-4 text-ink-muted" aria-hidden />
                <h3 className="text-title-sm text-ink">User Information</h3>
              </div>
              {canEditProfile && currentUser ? <EditProfileDialog user={currentUser} /> : null}
            </div>

            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-y-3">
              {details.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-body-sm text-ink-muted">{label}</dt>
                  <dd className="mb-2 text-body-sm break-words text-ink sm:mb-0">{value || "Not filled in"}</dd>
                </div>
              ))}
            </dl>

            {canEditProfile ? null : (
              <div className="mt-4 rounded-sm border border-border bg-surface-subtle p-3 text-caption text-ink-secondary">
                Profile changes (name, email, department, phone) are managed by the Superadmin. Contact the Superadmin if your data needs updating.
              </div>
            )}
          </div>
        </Card>

        {/* Kolom Kanan: Password */}
        <Card className="h-auto flex-row flex-wrap items-center justify-between gap-4 self-start lg:col-span-5">
          <div>
            <h3 className="text-title-sm text-ink">Password</h3>
            <p className="text-caption text-ink-muted">8 to 72 characters.</p>
          </div>
          <ChangePasswordDialog />
        </Card>
      </div>
    </div>
  );
}
