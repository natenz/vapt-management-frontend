import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";
import { createProject, currentMonth, getWorkload, monthLabel, TEST_METHODS } from "@/entities/project";
import { listUsers } from "@/entities/user";
import { TeamPicker } from "@/features/assign-project-team";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";
import { projectFormSchema, STEPS, type ProjectFormValues } from "../model/form";
import { toCreateProjectInput, type NewProjectValues } from "../model/to-create-input";

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

/** Wizard tiga langkah "Create Project Template". Dipasang hanya saat terbuka, jadi isiannya selalu mulai kosong. */
export function CreateProjectWizard({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Prefill tanggal lewat tautan (?mulai=YYYY-MM-DD&selesai=YYYY-MM-DD)
  const isoParam = (k: string) => {
    const v = params.get(k) ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
  };
  const queryClient = useQueryClient();
  const pms = useQuery({ queryKey: ["users", "project_manager"], queryFn: () => listUsers({ role: "project_manager" }) });
  const pentesters = useQuery({ queryKey: ["users", "pentester"], queryFn: () => listUsers({ role: "pentester" }) });
  const writers = useQuery({ queryKey: ["users", "technical_writer"], queryFn: () => listUsers({ role: "technical_writer" }) });

  const {
    register,
    control,
    handleSubmit,
    trigger,
    formState: { errors, isDirty },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      project_name: "",
      client_name: "",
      project_code: "",
      start_date: isoParam("mulai"),
      end_date: isoParam("selesai"),
      pm_id: "",
      resource_user_ids: [],
      projected_mandays: "",
      test_method: "black_box",
      scope_notes: "",
      rules_of_engagement: "",
    },
  });

  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const values = useWatch({ control });

  // Sesudah Next ditahan, pesan salah langkah itu ikut diperbarui selagi diperbaiki.
  useEffect(() => {
    if (tried) void trigger(STEPS[step]!.fields);
  }, [values, tried, step, trigger]);

  // Beban pentester dihitung di bulan mulai proyek (atau bulan ini sebelum tanggal diisi).
  const ym = /^\d{4}-\d{2}/.test(values.start_date ?? "") ? values.start_date!.slice(0, 7) : currentMonth();
  const workload = useQuery({ queryKey: ["workload", ym], queryFn: () => getWorkload(ym) });

  const create = useMutation({
    mutationFn: (v: NewProjectValues) => createProject(toCreateProjectInput(v)),
    onSuccess: (p) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      notify.success("Project template created", { description: "Status Draft. Hand it over to the PM from the detail page." });
      onClose();
      navigate(`/projects/${p.project_id}`);
    },
  });

  const requestClose = () => {
    if (create.isPending) return;
    if (isDirty) setConfirming(true);
    else onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!(await trigger(STEPS[step]!.fields, { shouldFocus: true }))) {
      setTried(true);
      return;
    }
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      setTried(false);
      return;
    }
    void handleSubmit((v) => create.mutate(v as NewProjectValues))();
  };

  const last = step === STEPS.length - 1;

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent size="lg" persistent className="flex max-h-[90dvh] flex-col p-5 sm:p-8">
        <DialogHeader>
          <DialogTitle>Create Project Template</DialogTitle>
          <DialogDescription>The PM fills in the assets under test and the pentester split per asset later, within the projected mandays.</DialogDescription>
        </DialogHeader>

        <ol aria-label="Steps" className="mt-5 grid grid-cols-3 gap-2">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === step ? "step" : undefined}
              className={cn("border-t-2 pt-2 text-caption", i <= step ? "border-brand" : "border-border", i === step ? "font-medium text-ink" : "text-ink-muted")}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>

        <form noValidate onSubmit={(e) => void submit(e)} className="mt-5 flex min-h-0 flex-1 flex-col">
          {/* key: tiap langkah mulai dari atas, bukan dari posisi gulir langkah sebelumnya. */}
          <div key={step} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1">
            {create.error ? (
              <Alert tone="error" title="Could not save the template" compact>
                {create.error.message}
              </Alert>
            ) : null}

            {step === 0 ? (
              <FieldGroup>
                <Field label="Project name" error={errors.project_name?.message}>{(f) => <Input {...f} {...register("project_name")} />}</Field>
                <Field label="Client name" error={errors.client_name?.message}>{(f) => <Input {...f} {...register("client_name")} />}</Field>
                <Field
                  label="Project code"
                  error={errors.project_code?.message}
                  helper="Used in finding codes, e.g. SKD becomes SKD-H-001. May be left empty; the project number is used instead (P12-H-001)."
                >
                  {(f) => <Input placeholder="SKD" maxLength={10} autoComplete="off" className="uppercase" {...f} {...register("project_code")} />}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Start date" error={errors.start_date?.message}>{(f) => <Input type="date" {...f} {...register("start_date")} />}</Field>
                  <Field label="End date" error={errors.end_date?.message}>{(f) => <Input type="date" {...f} {...register("end_date")} />}</Field>
                </div>
                <Field
                  label="Projected mandays"
                  helper="Total mandays limit for this project. The PM cannot enter more asset mandays than this. May be left empty for now; the PM can fill it in later."
                  error={errors.projected_mandays?.message}
                >
                  {(f) => <Input type="number" inputMode="decimal" min="0" step="0.5" placeholder="Example: 20" {...f} {...register("projected_mandays")} />}
                </Field>
                <Field label="Project Manager" error={errors.pm_id?.message}>
                  {(f) => (
                    <Controller
                      control={control}
                      name="pm_id"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger id={f.id} aria-invalid={f["aria-invalid"]}><SelectValue placeholder="Choose a Project Manager" /></SelectTrigger>
                          <SelectContent>
                            {(pms.data ?? []).map((u) => (
                              <SelectItem key={u.sys_user_id} value={String(u.sys_user_id)}>{u.profile?.full_name ?? u.username}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  )}
                </Field>
              </FieldGroup>
            ) : null}

            {step === 1 ? (
              <>
                <p className="text-body-sm text-ink-muted">Optional. The PM can fill it in later on the project page; it should be filled in before Assessment starts.</p>
                <FieldGroup>
                  <Field label="Testing method" helper="Written in the Method column of the report.">
                    {(f) => (
                      <select {...f} className={selectClass} {...register("test_method")}>
                        {TEST_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    )}
                  </Field>
                  <Field label="Scope limits" error={errors.scope_notes?.message} helper="What may and may not be tested, e.g. staging only, no DoS attacks.">
                    {(f) => <Textarea rows={3} {...f} {...register("scope_notes")} />}
                  </Field>
                  <Field
                    label="Rules of engagement and authorization"
                    error={errors.rules_of_engagement?.message}
                    helper="Permission letter number and date, client signatory, testing hours, tester source IPs, emergency contact."
                  >
                    {(f) => <Textarea rows={5} {...f} {...register("rules_of_engagement")} />}
                  </Field>
                </FieldGroup>
              </>
            ) : null}

            {last ? (
              <>
                <p className="text-body-sm text-ink-muted">People working on this project. The PM decides the assets and who tests which one.</p>
                {errors.resource_user_ids?.message ? <p role="alert" className="text-caption text-error">{errors.resource_user_ids.message}</p> : null}
                <Controller
                  control={control}
                  name="resource_user_ids"
                  render={({ field }) => (
                    <TeamPicker value={field.value ?? []} onChange={field.onChange} pentesters={pentesters.data ?? []} writers={writers.data ?? []} workload={workload.data ?? {}} monthLabel={monthLabel(ym)} />
                  )}
                />
              </>
            ) : null}
          </div>

          <DialogFooter className="mt-6 items-center">
            <Button type="button" variant="quiet" className="mr-auto" disabled={create.isPending} onClick={requestClose}>Cancel</Button>
            {step > 0 ? (
              <Button type="button" variant="outline" disabled={create.isPending} onClick={() => { setStep(step - 1); setTried(false); }}>Back</Button>
            ) : null}
            <Button key={last ? "save" : "next"} type="submit" variant="solid" loading={create.isPending}>
              {last ? "Save as Draft" : "Next"}
            </Button>
          </DialogFooter>
        </form>

        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent size="sm">
            <DialogHeader>
              <DialogTitle>Discard this project?</DialogTitle>
              <DialogDescription>What you typed has not been saved.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="quiet" onClick={() => setConfirming(false)}>Keep editing</Button>
              <Button type="button" variant="solid" onClick={onClose}>Discard</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
