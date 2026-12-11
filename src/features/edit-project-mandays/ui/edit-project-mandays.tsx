import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { updateProjectMandays, type ProjectDetail } from "@/entities/project";
import { useAccess, useSession } from "@/entities/session";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";

export function EditProjectMandays({ project }: { project: ProjectDetail }) {
  const user = useSession((s) => s.user);
  const access = useAccess();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (mandays: number) => updateProjectMandays(project.project_id, mandays),
    onSuccess: (updated) => {
      qc.setQueryData(["project", project.project_id], updated);
      void qc.invalidateQueries({ queryKey: ["project", project.project_id] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
      notify.success("Project mandays updated");
      setOpen(false);
    },
  });
  // Jatah mandays butuh centang update di Projects. BE: PM proyek mengubahnya di tahap mana pun, yang lain hanya di
  // Draft dan Scoping.
  const status = project.status?.status_name ?? "Draft";
  const allowed = access.scope === "own_pm" ? user?.sys_user_id === project.pm_id : status === "Draft" || status === "Scoping";
  if (!access.can("projects", "can_update") || !allowed) return null;

  const onOpenChange = (next: boolean) => {
    if (save.isPending) return;
    if (next) {
      setValue(String(project.projected_mandays ?? 0));
      setError(null);
      save.reset();
    }
    setOpen(next);
  };
  const submit = () => {
    const amount = Number(value);
    if (!value.trim() || !Number.isFinite(amount) || amount < 0 || amount > 999999.99 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
      setError("Enter mandays from 0 to 999999.99 with at most 2 decimals."); return;
    }
    if (amount > 0 && amount < project.total_mandays) {
      setError(`Project mandays must be at least ${project.total_mandays} md, matching the total of saved assets.`); return;
    }
    setError(null);
    save.mutate(amount);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild><Button type="button" variant="quiet" className="h-8 justify-start px-0 text-xs" leadingIcon={<Pencil />}>Edit project mandays</Button></DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Edit project mandays</DialogTitle>
          <DialogDescription>{project.project_name}</DialogDescription>
        </DialogHeader>
        <form className="mt-5 flex flex-col gap-4" noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <p className="text-body-sm text-ink-secondary">Used by assets: {project.total_mandays} md.</p>
          <Field label="Project mandays" error={error ?? undefined} helper="Mandays quota for all assets. 0 means the quota is not set.">
            {(field) => <Input {...field} type="number" min={0} max={999999.99} step="0.01" value={value} disabled={save.isPending} onChange={(e) => setValue(e.target.value)} />}
          </Field>
          {save.error ? <Alert tone="error" title="Mandays not saved yet" compact>{save.error.message}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" disabled={save.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" variant="solid" loading={save.isPending}>Save mandays</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
