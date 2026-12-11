import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useAccess } from "@/entities/session";
import { deleteRole, updateRole, type DataScope, type RoleDetail } from "@/entities/user";
import { roleLabel } from "@/shared/config/roles";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { notify } from "@/shared/ui/toast";
import { DATA_SCOPE_LABEL, DATA_SCOPE_OPTIONS } from "../model/data-scope";

type Props = {
  role: RoleDetail | undefined;
  open: boolean;
  onClose: () => void;
  onEdit: (role: RoleDetail) => void;
};

/** Detail satu role: cakupan proyeknya, dan ubah atau hapus untuk role buatan. */
export function RoleInfoDialog({ role, open, onClose, onEdit }: Props) {
  return (
    <Dialog open={open && role !== undefined} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="sm">{role ? <RoleInfo key={role.role_id} role={role} onClose={onClose} onEdit={onEdit} /> : null}</DialogContent>
    </Dialog>
  );
}

function RoleInfo({ role, onClose, onEdit }: { role: RoleDetail; onClose: () => void; onEdit: (role: RoleDetail) => void }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const canDelete = useAccess().can("roles", "can_delete");
  const users = role.user_count ?? 0;
  const scope = (role.data_scope ?? "assigned") as DataScope;
  const scopeId = `scope-${role.role_id}`;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["roles"] });
    // Hak akun yang sedang masuk ikut berubah kalau role-nya yang diedit.
    void queryClient.invalidateQueries({ queryKey: ["session"] });
  };
  const changeScope = useMutation({
    mutationFn: (next: DataScope) => updateRole(role.role_id, { data_scope: next }),
    onSuccess: () => {
      refresh();
      notify.success("Project scope updated");
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteRole(role.role_id),
    onSuccess: () => {
      onClose();
      refresh();
      notify.success("Role deleted");
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle>{roleLabel(role.role_name)}</DialogTitle>
          <span className="rounded-xs bg-surface-subtle px-1.5 py-0.5 text-caption text-ink-secondary">{role.is_system ? "Built-in" : "Custom"}</span>
        </div>
        <DialogDescription>{role.description || "No description."}</DialogDescription>
      </DialogHeader>

      <p className="text-body-sm text-ink-secondary">{plural(users, "user")} with this role.</p>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={scopeId} className="text-body-sm text-ink-secondary">
          Projects reached
        </label>
        {role.is_system ? (
          <span className="text-body-sm text-ink">{DATA_SCOPE_LABEL[scope]}</span>
        ) : (
          <select
            id={scopeId}
            defaultValue={scope}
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
      {remove.error ? (
        <Alert tone="error" title="Could not delete the role" compact>
          {remove.error.message}
        </Alert>
      ) : null}

      {role.is_system ? null : confirming ? (
        <>
          <p className="text-body-sm text-ink">
            Delete <strong>{role.role_name}</strong> and its permissions? This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="quiet" disabled={remove.isPending} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="solid" loading={remove.isPending} onClick={() => remove.mutate()}>
              Yes, delete role
            </Button>
          </DialogFooter>
        </>
      ) : (
        <>
          {canDelete && users > 0 ? (
            <p className="text-caption text-ink-muted">
              <span>{plural(users, "user")} still have this role.</span> <span>Change their roles first to delete it.</span>
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="quiet" leadingIcon={<Pencil />} onClick={() => onEdit(role)}>
              Edit details
            </Button>
            {canDelete ? (
              <Button variant="quiet" className="text-error hover:bg-error-bg" leadingIcon={<Trash2 />} disabled={users > 0} onClick={() => setConfirming(true)}>
                Delete role
              </Button>
            ) : null}
          </DialogFooter>
        </>
      )}
    </div>
  );
}
