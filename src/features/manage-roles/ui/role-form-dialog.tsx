import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { createRole, updateRole, type DataScope, type RoleDetail } from "@/entities/user";
import { roleLabel } from "@/shared/config/roles";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";
import { DATA_SCOPE_OPTIONS } from "../model/data-scope";

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

type Props = {
  /** Diisi = ubah role ini; kosong = role baru. */
  role?: RoleDetail;
  /** Daftar role untuk "Start from the rights of" (hanya role baru). */
  roles?: RoleDetail[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (role: RoleDetail) => void;
};

export function RoleFormDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        {/* Isi dialog baru dipasang tiap kali dibuka, jadi isian lama tidak terbawa ke pembukaan berikutnya. */}
        <RoleForm onOpenChange={onOpenChange} {...rest} />
      </DialogContent>
    </Dialog>
  );
}

function RoleForm({ role, roles = [], onOpenChange, onSaved }: Omit<Props, "open">) {
  const queryClient = useQueryClient();
  const id = useId();
  const editing = role !== undefined;
  const [name, setName] = useState(role?.role_name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [scope, setScope] = useState<DataScope>((role?.data_scope as DataScope | undefined) ?? "assigned");
  const [copyFrom, setCopyFrom] = useState(0);
  const [nameError, setNameError] = useState<string>();

  const save = useMutation({
    mutationFn: () =>
      role
        ? updateRole(role.role_id, { role_name: name.trim(), description: description.trim() })
        : createRole({
            role_name: name.trim(),
            description: description.trim(),
            data_scope: scope,
            ...(copyFrom ? { copy_from_role_id: copyFrom } : {}),
          }),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
      notify.success(editing ? "Role updated" : "Role created");
      onOpenChange(false);
      onSaved?.(saved);
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Enter a role name");
      return;
    }
    save.mutate();
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{editing ? "Edit role" : "New role"}</DialogTitle>
        <DialogDescription>
          {editing ? "Change the name and description of this role." : "A new role starts with no access unless you copy another role."}
        </DialogDescription>
      </DialogHeader>

      {save.error ? (
        <Alert tone="error" title={editing ? "Could not update the role" : "Could not create the role"} compact>
          {save.error.message}
        </Alert>
      ) : null}

      <FieldGroup>
        <Field label="Name" error={nameError}>
          {(f) => (
            <Input
              autoFocus
              placeholder="Auditor"
              {...f}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(undefined);
              }}
            />
          )}
        </Field>
        <Field label="Description">
          {(f) => <Input placeholder="What this role is for" {...f} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        {!editing ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-scope`} className="text-label text-ink">
                Projects reached
              </label>
              <select id={`${id}-scope`} className={selectClass} value={scope} onChange={(e) => setScope(e.target.value as DataScope)}>
                {DATA_SCOPE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-copy`} className="text-label text-ink">
                Start from the rights of
              </label>
              <select id={`${id}-copy`} className={selectClass} value={copyFrom} onChange={(e) => setCopyFrom(Number(e.target.value))}>
                <option value={0}>Nothing (no access)</option>
                {roles.map((r) => (
                  <option key={r.role_id} value={r.role_id}>
                    {roleLabel(r.role_name)}
                  </option>
                ))}
              </select>
              <p className="text-caption text-ink-muted">You can change every right after the role is created.</p>
            </div>
          </>
        ) : null}
      </FieldGroup>

      <DialogFooter>
        <Button type="button" variant="quiet" disabled={save.isPending} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" variant="solid" loading={save.isPending}>
          {editing ? "Save changes" : "Create role"}
        </Button>
      </DialogFooter>
    </form>
  );
}
