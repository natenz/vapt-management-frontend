import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";
import { z } from "zod";
import { createProject, currentMonth, getWorkload, monthLabel, TEST_METHODS } from "@/entities/project";
import { listUsers } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";
import { TeamPicker } from "@/features/assign-project-team";
import { toCreateProjectInput } from "../model/to-create-input";

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

const schema = z
  .object({
    project_name: z.string().trim().min(1, "Project name is required"),
    client_name: z.string().trim().min(1, "Client name is required"),
    project_code: z.string().trim().regex(/^[A-Za-z0-9]{0,10}$/, "Letters and numbers only, at most 10 characters"),
    start_date: z.string().min(1, "Start date is required"),
    end_date: z.string().min(1, "End date is required"),
    pm_id: z.string().min(1, "Choose a Project Manager"),
    resource_user_ids: z.array(z.number()).min(1, "Choose at least one team member"),
    projected_mandays: z
      .string()
      .trim()
      .refine((v) => v === "" || (Number(v) > 0 && Math.abs(Number(v) * 100 - Math.round(Number(v) * 100)) < 1e-6), "Enter a number above 0 (at most 2 decimals), or leave empty"),
    test_method: z.enum(["black_box", "grey_box", "white_box"]),
    scope_notes: z.string().max(5000, "At most 5000 characters"),
    rules_of_engagement: z.string().max(5000, "At most 5000 characters"),
  })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, {
    path: ["end_date"],
    message: "The end date must be after the start date",
  });
type FormValues = z.input<typeof schema>;

export function ProjectNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Prefill tanggal lewat tautan (?mulai=YYYY-MM-DD&selesai=YYYY-MM-DD)
  const isoParam = (k: string) => {
    const v = params.get(k) ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  };
  const queryClient = useQueryClient();
  const pms = useQuery({ queryKey: ["users", "project_manager"], queryFn: () => listUsers({ role: "project_manager" }) });
  const pentesters = useQuery({ queryKey: ["users", "pentester"], queryFn: () => listUsers({ role: "pentester" }) });
  const writers = useQuery({ queryKey: ["users", "technical_writer"], queryFn: () => listUsers({ role: "technical_writer" }) });

  const { register, control, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      resource_user_ids: [],
      projected_mandays: "",
      project_code: "",
      test_method: "black_box",
      scope_notes: "",
      rules_of_engagement: "",
      start_date: isoParam("mulai") ?? "",
      end_date: isoParam("selesai") ?? "",
    },
  });

  // Beban pentester dihitung di bulan mulai proyek (atau bulan ini sebelum tanggal diisi).
  const startDate = useWatch({ control, name: "start_date" });
  const ym = /^\d{4}-\d{2}/.test(startDate ?? "") ? startDate!.slice(0, 7) : currentMonth();
  const workload = useQuery({ queryKey: ["workload", ym], queryFn: () => getWorkload(ym) });

  const mutation = useMutation({
    mutationFn: (v: z.output<typeof schema>) => createProject(toCreateProjectInput(v)),
    onSuccess: (p) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      notify.success("Project template created", { description: "Status Draft. Hand it over to the PM from the detail page." });
      navigate(`/projects/${p.project_id}`);
    },
  });

  return (
    <form noValidate onSubmit={handleSubmit((v) => mutation.mutate(v as z.output<typeof schema>))} className="flex flex-col gap-8">
      <PageHeader
        title="Create Project Template"
        description="Fill in the project name, dates, projected mandays, PM, and team members. The PM fills in the assets under test and the pentester split per asset later, within the projected mandays."
        action={<Button type="submit" variant="solid" loading={mutation.isPending}>Save as Draft</Button>}
      />

      {mutation.error ? (
        <Alert tone="error" title="Could not save the template">
          {mutation.error.message}
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6" aria-labelledby="info">
        <h2 id="info" className="text-title-md text-ink">Project information</h2>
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
      </section>

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6" aria-labelledby="scope">
        <div>
          <h2 id="scope" className="text-title-md text-ink">Scope &amp; authorization</h2>
          <p className="text-body-sm text-ink-muted">Optional. The PM can fill it in later on the project page; it should be filled in before Assessment starts.</p>
        </div>
        <FieldGroup>
          <Field label="Testing method" helper="Written in the Method column of the report.">
            {(f) => (
              <select {...f} className={selectClass} {...register("test_method")}>
                {TEST_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            )}
          </Field>
          <Field
            label="Scope limits"
            error={errors.scope_notes?.message}
            helper="What may and may not be tested, e.g. staging only, no DoS attacks."
          >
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
      </section>

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6" aria-labelledby="team">
        <div>
          <h2 id="team" className="text-title-md text-ink">Project team members</h2>
          <p className="text-body-sm text-ink-muted">People working on this project. The PM decides the assets and who tests which one.</p>
        </div>
        {errors.resource_user_ids?.message ? <p className="text-caption text-error">{errors.resource_user_ids.message}</p> : null}
        <Controller
          control={control}
          name="resource_user_ids"
          render={({ field }) => (
            <TeamPicker value={field.value ?? []} onChange={field.onChange} pentesters={pentesters.data ?? []} writers={writers.data ?? []} workload={workload.data ?? {}} monthLabel={monthLabel(ym)} />
          )}
        />
      </section>
    </form>
  );
}
