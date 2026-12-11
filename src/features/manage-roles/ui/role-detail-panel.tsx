import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  deleteRole,
  getRolePermissions,
  setRolePermissions,
  updateRole,
  type DataScope,
  type RoleDetail,
  type RolePermissionInput,
} from "@/entities/user";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { roleLabel } from "@/shared/config/roles";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";
import { DATA_SCOPE_LABEL, DATA_SCOPE_OPTIONS } from "../model/data-scope";
import { menuHasAction } from "../model/menu-actions";
import { RoleFormDialog } from "./role-form-dialog";

const ACTIONS = [
  ["can_read", "read"],
  ["can_create", "create"],
  ["can_update", "update"],
  ["can_delete", "delete"],
  ["can_approve", "approve"],
  ["can_print", "print"],
] as const;
type ActionKey = (typeof ACTIONS)[number][0];

// Kelompok menu di matriks; menu baru yang belum terdaftar di sini masuk ke "Other".
const GROUPS: { label: string; keys: string[] }[] = [
  { label: "Work", keys: ["dashboard", "dashboard_exposure", "projects", "assets", "schedule", "findings", "finding_code", "report"] },
  { label: "Planning", keys: ["resources", "calendar", "holidays"] },
  { label: "Library", keys: ["catalog"] },
  { label: "Administration", keys: ["users", "roles"] },
];

// Hanya Super Admin yang mengurus user dan hak akses (keputusan user, 10 Des 2026): role lain tidak bisa diberi hak
// di Users dan Role Permissions, dan Super Admin tidak mengurus proyek. BE menolak kalau dilanggar.
const ADMIN_MENUS = ["users", "roles"];
const SUPER_ADMIN_MENUS = ["dashboard", ...ADMIN_MENUS];

/** Hak yang menjaga Super Admin tetap bisa mengurus akses; BE menolak kalau dicabut. */
const LOCKED_FOR_SUPER_ADMIN: Record<string, ActionKey[]> = {
  users: ["can_read"],
  roles: ["can_read", "can_update"],
};

const toInput = (p: RoleMenuPermission): RolePermissionInput => ({
  menu_key: p.menu_key,
  can_read: p.can_read,
  can_create: p.can_create,
  can_update: p.can_update,
  can_delete: p.can_delete,
  can_approve: p.can_approve,
  can_print: p.can_print,
});

const differs = (a: RolePermissionInput, b: RoleMenuPermission) => ACTIONS.filter(([key]) => a[key] !== b[key]).length;

/** Detail satu role: kepala (nama, cakupan, hapus), matriks hak per menu, dan bar simpan. */
export function RoleDetailPanel({ role, onDeleted }: { role: RoleDetail; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const permissions = useQuery({ queryKey: ["roles", role.role_id, "permissions"], queryFn: () => getRolePermissions(role.role_id) });
  // Menu yang sudah diubah di layar, belum disimpan: kunci menu -> hak lengkap.
  const [edits, setEdits] = useState<Record<string, RolePermissionInput>>({});
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isSystem = Boolean(role.is_system);
  const locked = role.role_name === "super_admin" ? LOCKED_FOR_SUPER_ADMIN : {};
  const rows = (permissions.data ?? []).filter((r) =>
    role.role_name === "super_admin" ? SUPER_ADMIN_MENUS.includes(r.menu_key) : !ADMIN_MENUS.includes(r.menu_key),
  );
  const changeCount = rows.reduce((n, row) => n + (edits[row.menu_key] ? differs(edits[row.menu_key]!, row) : 0), 0);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["roles"] });
    // Hak akun yang sedang masuk ikut berubah kalau role-nya yang diedit.
    void queryClient.invalidateQueries({ queryKey: ["session"] });
  };

  const save = useMutation({
    mutationFn: () => setRolePermissions(role.role_id, Object.values(edits)),
    onSuccess: () => {
      setEdits({});
      refresh();
      notify.success("Permissions saved");
    },
  });

  const changeScope = useMutation({
    mutationFn: (scope: DataScope) => updateRole(role.role_id, { data_scope: scope }),
    onSuccess: () => {
      refresh();
      notify.success("Project scope updated");
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteRole(role.role_id),
    onSuccess: () => {
      refresh();
      notify.success("Role deleted");
      setDeleteOpen(false);
      onDeleted();
    },
  });

  const toggle = (row: RoleMenuPermission, key: ActionKey) => {
    const base = edits[row.menu_key] ?? toInput(row);
    const next = { ...base, [key]: !base[key] };
    setEdits((current) => {
      const copy = { ...current };
      if (differs(next, row) === 0) delete copy[row.menu_key];
      else copy[row.menu_key] = next;
      return copy;
    });
  };

  const known = new Set(GROUPS.flatMap((g) => g.keys));
  const groups = [
    ...GROUPS.map((g) => ({ label: g.label, items: g.keys.flatMap((k) => rows.filter((r) => r.menu_key === k)) })),
    { label: "Other", items: rows.filter((r) => !known.has(r.menu_key)) },
  ].filter((g) => g.items.length > 0);

  const users = role.user_count ?? 0;
  const scope = (role.data_scope ?? "assigned") as DataScope;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-title-sm text-ink">{roleLabel(role.role_name)}</h2>
            <span className="rounded-xs bg-surface-subtle px-1.5 py-0.5 text-caption text-ink-secondary">
              {isSystem ? "Built-in" : "Custom"}
            </span>
          </div>
          <p className="text-body-sm text-ink-muted">{role.description || "No description."}</p>
        </div>
        {!isSystem ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="quiet" leadingIcon={<Pencil />} onClick={() => setEditOpen(true)}>
              Edit details
            </Button>
            <Button variant="quiet" className="text-error hover:bg-error-bg" leadingIcon={<Trash2 />} disabled={users > 0} onClick={() => setDeleteOpen(true)}>
              Delete role
            </Button>
          </div>
        ) : null}
      </div>

      {!isSystem && users > 0 ? (
        <p className="text-caption text-ink-muted">
          <span>{plural(users, "user")} still have this role.</span> <span>Change their roles first to delete it.</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={`scope-${role.role_id}`} className="text-body-sm text-ink-secondary">
          Projects reached
        </label>
        {isSystem ? (
          <span className="text-body-sm text-ink">{DATA_SCOPE_LABEL[scope]}</span>
        ) : (
          <select
            id={`scope-${role.role_id}`}
            value={scope}
            disabled={changeScope.isPending}
            onChange={(e) => changeScope.mutate(e.target.value as DataScope)}
            className="h-10 rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring"
          >
            {DATA_SCOPE_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </div>

      {changeScope.error ? (
        <Alert tone="error" title="Could not change the project scope" compact>
          {changeScope.error.message}
        </Alert>
      ) : null}
      {permissions.error ? (
        <Alert tone="error" title="Could not load permissions" compact>
          {permissions.error.message}
        </Alert>
      ) : null}
      {save.error ? (
        <Alert tone="error" title="Could not save permissions" compact>
          {save.error.message}
        </Alert>
      ) : null}

      {permissions.isLoading ? <Skeleton className="h-64" /> : null}
      {rows.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[34rem] border-collapse text-body-sm">
            <caption className="sr-only">What {roleLabel(role.role_name)} can do on each menu</caption>
            <thead>
              <tr className="text-caption text-ink-muted">
                <th scope="col" className="px-3 py-2 text-left font-normal">
                  Menu
                </th>
                {ACTIONS.map(([, word]) => (
                  <th key={word} scope="col" className="px-2 py-2 text-center font-normal capitalize">
                    {word}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <GroupRows key={group.label} label={group.label}>
                  {group.items.map((row) => {
                    const shown = edits[row.menu_key] ?? row;
                    return (
                      <tr key={row.menu_key} className="border-t border-border">
                        <th scope="row" className="px-3 py-1.5 text-left font-normal text-ink">
                          {row.menu_name}
                        </th>
                        {ACTIONS.map(([key, word]) => {
                          const available = menuHasAction(row.menu_key, key);
                          const isLocked = available && (locked[row.menu_key]?.includes(key) ?? false);
                          return (
                            <td key={key} className="px-2 py-1.5">
                              {/* Gembok ditaruh di luar alur supaya kotaknya tetap sejajar di tengah kolom. */}
                              <span className="relative mx-auto flex size-4">
                                <Checkbox
                                  aria-label={`${row.menu_name} ${word}`}
                                  checked={available && shown[key]}
                                  disabled={!available || isLocked}
                                  title={
                                    !available
                                      ? `${row.menu_name} has no ${word} action`
                                      : isLocked
                                        ? "Always on for Super Admin, so someone can always manage access"
                                        : undefined
                                  }
                                  className={available ? undefined : "disabled:border-border disabled:bg-border"}
                                  onCheckedChange={() => toggle(row, key)}
                                />
                                {isLocked ? <Lock className="absolute top-0.5 left-full ml-1 size-3 text-ink-muted" aria-hidden /> : null}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </GroupRows>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {changeCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-warning-bg px-3 py-2 text-body-sm text-ink">
          <span>
            {changeCount} unsaved {changeCount === 1 ? "change" : "changes"}
          </span>
          <span className="flex gap-2">
            <Button variant="quiet" disabled={save.isPending} onClick={() => setEdits({})}>
              Discard
            </Button>
            <Button variant="solid" loading={save.isPending} onClick={() => save.mutate()}>
              Save changes
            </Button>
          </span>
        </div>
      ) : null}

      <RoleFormDialog role={role} open={editOpen} onOpenChange={setEditOpen} />

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete role</DialogTitle>
            <DialogDescription>
              Delete <strong className="text-ink">{role.role_name}</strong> and its permissions? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {remove.error ? (
            <Alert tone="error" title="Could not delete the role" compact>
              {remove.error.message}
            </Alert>
          ) : null}
          <DialogFooter>
            <Button variant="quiet" disabled={remove.isPending} onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="solid" loading={remove.isPending} onClick={() => remove.mutate()}>
              Yes, delete role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function GroupRows({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="bg-surface-subtle">
        <th scope="colgroup" colSpan={7} className="px-3 py-1 text-left text-caption font-normal text-ink-muted">
          {label}
        </th>
      </tr>
      {children}
    </>
  );
}
