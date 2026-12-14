import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { deleteProject, type ProjectDetail } from "@/entities/project";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { notify } from "@/shared/ui/toast";

/** Tombol hapus proyek dengan popup konfirmasi (pola yang sama dengan hapus temuan). Tidak bisa dibatalkan. */
export function DeleteProject({ project }: { project: ProjectDetail }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteProject(project.project_id),
    onSuccess: () => {
      notify.success("Project deleted", { description: project.project_name });
      navigate("/projects", { replace: true });
      queryClient.removeQueries({ queryKey: ["project", project.project_id] });
      for (const key of ["projects", "workload", "exposure"]) void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  return (
    <>
      <Button
        type="button"
        variant="outline"
        leadingIcon={<Trash2 />}
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        Delete project
      </Button>
      <Dialog open={open} onOpenChange={(next) => !remove.isPending && setOpen(next)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
          </DialogHeader>
          <div className="mt-4 flex flex-col rounded-sm border border-border px-3 py-2">
            <span className="break-words text-title-sm text-ink">{project.project_name}</span>
            <span className="text-caption text-ink-muted">{project.client_name}</span>
          </div>
          <DialogDescription className="mt-3">
            The project with its assets, team assignments, findings, and evidence photos will be deleted. This cannot be
            undone.
          </DialogDescription>
          {remove.error ? (
            <Alert tone="error" title="Could not delete the project" compact>
              {remove.error.message}
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="quiet" disabled={remove.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="solid" loading={remove.isPending} onClick={() => remove.mutate()}>
              Delete project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
