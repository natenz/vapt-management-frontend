import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { getRolePermissions, listRoles, setUserRoles, type User } from "@/entities/user";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { roleLabel } from "@/shared/config/roles";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";

const ACTIONS = [
  ["can_read", "read"],
  ["can_create", "create"],
  ["can_update", "update"],
  ["can_delete", "delete"],
  ["can_approve", "approve"],
  ["can_print", "print"],
] as const;

/** "Read, create, update": hak di satu menu sebagai kalimat pendek. */
function rightsText(row: RoleMenuPermission): string {
  const words = ACTIONS.filter(([key]) => row[key]).map(([, word]) => word);
  const text = words.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Panel samping: role seseorang, role defaultnya, dan apa yang bisa dilakukan sebagai tiap role. */
export function UserRolesSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const id = useId();
  const roles = useQuery({ queryKey: ["roles"], queryFn: listRoles });
  const [selected, setSelected] = useState<number[]>(() => user.roles?.map((r) => r.role_id) ?? [user.role_id]);
  const [defaultId, setDefaultId] = useState(user.default_role_id ?? user.role_id);
  const [viewingId, setViewingId] = useState(defaultId);

  const viewed = selected.includes(viewingId) ? viewingId : defaultId;
  const permissions = useQuery({ queryKey: ["roles", viewed, "permissions"], queryFn: () => getRolePermissions(viewed) });
  const nameOf = (roleId: number) => roleLabel(roles.data?.find((r) => r.role_id === roleId)?.role_name);

  const save = useMutation({
    mutationFn: () => setUserRoles(user.sys_user_id, { role_ids: selected, default_role_id: defaultId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
      notify.success("Roles updated");
      onClose();
    },
  });

  const toggle = (roleId: number) => {
    const next = selected.includes(roleId) ? selected.filter((x) => x !== roleId) : [...selected, roleId];
    if (next.length === 0) return;
    setSelected(next);
    if (!next.includes(defaultId)) setDefaultId(next[0]!);
  };

  const granted = (permissions.data ?? []).filter((row) => ACTIONS.some(([key]) => row[key]));

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader className="px-5 py-5 sm:px-8">
          <SheetTitle className="break-words">{user.profile?.full_name ?? user.username}</SheetTitle>
          <SheetDescription className="break-all">{user.email}</SheetDescription>
        </SheetHeader>

        <SheetBody className="flex flex-col gap-6 px-5 sm:px-8">
          {save.error ? (
            <Alert tone="error" title="Could not save roles">
              {save.error.message}
            </Alert>
          ) : null}

          <fieldset className="flex flex-col">
            <legend className="mb-1 text-title-sm text-ink">Roles</legend>
            {roles.isLoading ? <Skeleton className="h-40" /> : null}
            {roles.error ? <p className="text-body-sm text-error">{roles.error.message}</p> : null}
            {(roles.data ?? []).map((role) => {
              const checked = selected.includes(role.role_id);
              const label = roleLabel(role.role_name);
              return (
                <div key={role.role_id} className="flex min-h-11 items-center justify-between gap-3 border-b border-border last:border-b-0">
                  <span className="flex items-center gap-3">
                    <Checkbox
                      id={`${id}-${role.role_id}`}
                      checked={checked}
                      // Setiap orang butuh minimal satu role.
                      disabled={checked && selected.length === 1}
                      onCheckedChange={() => toggle(role.role_id)}
                    />
                    <label htmlFor={`${id}-${role.role_id}`} className="py-2 text-body-sm text-ink">
                      {label}
                    </label>
                  </span>
                  {checked ? (
                    role.role_id === defaultId ? (
                      <span className="text-caption text-ink-muted">Default</span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Set ${label} as default`}
                        onClick={() => setDefaultId(role.role_id)}
                        className="rounded-xs px-2 py-1 text-caption text-brand hover:underline focus-ring"
                      >
                        Set as default
                      </button>
                    )
                  ) : null}
                </div>
              );
            })}
            <p className="mt-2 text-caption text-ink-muted">The default role is used right after sign in.</p>
          </fieldset>

          <section aria-labelledby={`${id}-can`} className="flex flex-col gap-3">
            <h3 id={`${id}-can`} className="text-title-sm text-ink">
              What they can do
            </h3>
            {selected.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {selected.map((roleId) => (
                  <button
                    key={roleId}
                    type="button"
                    aria-label={`Can do as ${nameOf(roleId)}`}
                    aria-pressed={roleId === viewed}
                    onClick={() => setViewingId(roleId)}
                    className={cn(
                      "rounded-sm border px-3 py-1 text-caption focus-ring",
                      roleId === viewed ? "border-brand-soft bg-brand-soft text-ink" : "border-border text-ink-secondary hover:border-border-strong",
                    )}
                  >
                    {nameOf(roleId)}
                  </button>
                ))}
              </div>
            ) : null}
            {permissions.isLoading ? <Skeleton className="h-32" /> : null}
            {permissions.error ? <p className="text-body-sm text-error">{permissions.error.message}</p> : null}
            {permissions.data && granted.length === 0 ? <p className="text-body-sm text-ink-muted">This role has no access yet.</p> : null}
            {granted.length > 0 ? (
              <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-body-sm">
                {granted.map((row) => (
                  <div key={row.menu_key} className="contents">
                    <dt className="text-ink-muted">{row.menu_name}</dt>
                    <dd className="text-ink">{rightsText(row)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
        </SheetBody>

        <SheetFooter className="px-5 sm:px-8">
          <SheetClose asChild>
            <Button variant="quiet">Cancel</Button>
          </SheetClose>
          <Button variant="solid" loading={save.isPending} onClick={() => save.mutate()}>
            Save changes
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
