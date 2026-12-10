import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { listRoles } from "@/entities/user";
import { RoleDetailPanel, RoleFormDialog } from "@/features/manage-roles";
import { roleLabel } from "@/shared/config/roles";
import { cn } from "@/shared/lib/cn";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

/** Role Permissions: daftar role di kiri, hak role terpilih di kanan. Hanya Super Admin yang membukanya. */
export function RolesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["roles"], queryFn: listRoles });
  const [selectedId, setSelectedId] = useState<number>();
  const [createOpen, setCreateOpen] = useState(false);

  const roles = data ?? [];
  // Role yang dipilih sudah hilang (dihapus): kembali ke yang pertama.
  const selected = roles.find((r) => r.role_id === selectedId) ?? roles[0];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Role Permissions"
        description="Choose what each role can do. Changes apply on the next request."
        action={
          <Button variant="solid" leadingIcon={<Plus />} onClick={() => setCreateOpen(true)}>
            New role
          </Button>
        }
      />
      {error ? (
        <Alert tone="error" title="Could not load roles">
          {error.message}
        </Alert>
      ) : null}
      {isLoading ? <Skeleton className="h-64" /> : null}
      {roles.length > 0 ? (
        <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <ul aria-label="Roles" className="flex flex-col gap-1 lg:self-start">
            {roles.map((role) => {
              const on = role.role_id === selected?.role_id;
              return (
                <li key={role.role_id}>
                  <button
                    type="button"
                    aria-current={on || undefined}
                    onClick={() => setSelectedId(role.role_id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-sm border px-3 py-2 text-left focus-ring",
                      on ? "border-border-strong bg-surface-subtle" : "border-transparent hover:bg-surface-subtle",
                    )}
                  >
                    <span className="min-w-0 truncate text-body-sm text-ink">{roleLabel(role.role_name)}</span>
                    <span className="shrink-0 text-caption text-ink-muted">{plural(role.user_count ?? 0, "user")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {selected ? (
            <RoleDetailPanel key={selected.role_id} role={selected} onDeleted={() => setSelectedId(undefined)} />
          ) : null}
        </div>
      ) : null}

      <RoleFormDialog roles={roles} open={createOpen} onOpenChange={setCreateOpen} onSaved={(role) => setSelectedId(role.role_id)} />
    </div>
  );
}
