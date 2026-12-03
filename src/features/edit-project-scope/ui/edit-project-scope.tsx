import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import {
  canEditProjectScope,
  TEST_METHODS,
  updateProjectScope,
  type ProjectDetail,
  type ProjectScopeInput,
  type TestMethod,
} from "@/entities/project";
import { useSession } from "@/entities/session";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Field } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";

const MAX_LENGTH = 5000;
const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

/** Tombol dan dialog ubah ruang lingkup + otorisasi proyek. Tidak tampil bagi yang tidak boleh mengubah. */
export function EditProjectScope({ project }: { project: ProjectDetail }) {
  const user = useSession((s) => s.user);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ProjectScopeInput>(initial(project));
  const [errors, setErrors] = useState<Partial<Record<"scope_notes" | "rules_of_engagement", string>>>({});

  const save = useMutation({
    mutationFn: (input: ProjectScopeInput) => updateProjectScope(project.project_id, input),
    onSuccess: (updated) => {
      qc.setQueryData(["project", project.project_id], updated);
      void qc.invalidateQueries({ queryKey: ["project", project.project_id] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
      notify.success("Ruang lingkup dan otorisasi diperbarui");
      setOpen(false);
    },
  });

  if (!canEditProjectScope(project, user?.role?.role_name ?? "", user?.sys_user_id)) return null;

  const onOpenChange = (next: boolean) => {
    if (save.isPending) return;
    if (next) {
      setForm(initial(project));
      setErrors({});
      save.reset();
    }
    setOpen(next);
  };
  const submit = () => {
    const found: typeof errors = {};
    if (form.scope_notes.length > MAX_LENGTH) found.scope_notes = `Maksimal ${MAX_LENGTH} karakter.`;
    if (form.rules_of_engagement.length > MAX_LENGTH) found.rules_of_engagement = `Maksimal ${MAX_LENGTH} karakter.`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    save.mutate(form);
  };
  const set = <K extends keyof ProjectScopeInput>(key: K, value: ProjectScopeInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="quiet" className="h-8 px-2 text-xs" leadingIcon={<Pencil />} aria-label="Ubah ruang lingkup">
          Ubah
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Ruang lingkup &amp; otorisasi</DialogTitle>
          <DialogDescription>{project.project_name}</DialogDescription>
        </DialogHeader>
        <form className="mt-5 flex flex-col gap-4" noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <Field label="Metode pengujian" helper="Tertulis di kolom Metode pada report.">
            {(f) => (
              <select {...f} className={selectClass} value={form.test_method} disabled={save.isPending} onChange={(e) => set("test_method", e.target.value as TestMethod)}>
                {TEST_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            )}
          </Field>
          <Field
            label="Batasan ruang lingkup"
            error={errors.scope_notes}
            helper="Apa yang boleh dan tidak boleh diuji, mis. hanya staging, tanpa serangan DoS, subdomain tertentu."
          >
            {(f) => <Textarea {...f} rows={4} value={form.scope_notes} disabled={save.isPending} onChange={(e) => set("scope_notes", e.target.value)} />}
          </Field>
          <Field
            label="Rules of engagement dan otorisasi"
            error={errors.rules_of_engagement}
            helper="Nomor dan tanggal surat izin, penandatangan dari klien, jam pengujian, IP sumber tester, kontak darurat, dan larangan lain."
          >
            {(f) => <Textarea {...f} rows={6} value={form.rules_of_engagement} disabled={save.isPending} onChange={(e) => set("rules_of_engagement", e.target.value)} />}
          </Field>
          {save.error ? <Alert tone="error" title="Belum tersimpan" compact>{save.error.message}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" disabled={save.isPending} onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" variant="solid" loading={save.isPending}>Simpan</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function initial(p: ProjectDetail): ProjectScopeInput {
  const method = TEST_METHODS.find((m) => m.value === p.test_method)?.value ?? "black_box";
  return { test_method: method, scope_notes: p.scope_notes ?? "", rules_of_engagement: p.rules_of_engagement ?? "" };
}
