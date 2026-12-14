import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useAccess } from "@/entities/session";
import { listRoles } from "@/entities/user";
import { MenuFormDialog, PermissionMatrix, RoleFormDialog } from "@/features/manage-roles";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

/** Role Permissions: hak semua role dalam satu tabel. Hanya Super Admin yang membukanya. */
export function RolesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["roles"], queryFn: listRoles });
  const [createOpen, setCreateOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const roles = data ?? [];
  const canCreate = useAccess().can("roles", "can_create");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Role Permissions"
        description="Tick which roles can use each action. Changes apply on the next request."
        action={
          canCreate ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" leadingIcon={<Plus />} onClick={() => setMenuOpen(true)}>
                Add menu
              </Button>
              <Button variant="solid" leadingIcon={<Plus />} onClick={() => setCreateOpen(true)}>
                New role
              </Button>
            </div>
          ) : undefined
        }
      />
      {error ? (
        <Alert tone="error" title="Could not load roles">
          {error.message}
        </Alert>
      ) : null}
      {isLoading ? <Skeleton className="h-96" /> : null}
      {roles.length > 0 ? <PermissionMatrix roles={roles} /> : null}

      <RoleFormDialog roles={roles} open={createOpen} onOpenChange={setCreateOpen} />
      <MenuFormDialog open={menuOpen} onOpenChange={setMenuOpen} />
    </div>
  );
}
