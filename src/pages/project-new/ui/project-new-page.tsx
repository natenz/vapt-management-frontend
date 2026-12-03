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
    project_name: z.string().trim().min(1, "Nama proyek wajib diisi"),
    client_name: z.string().trim().min(1, "Nama klien wajib diisi"),
    project_code: z.string().trim().regex(/^[A-Za-z0-9]{0,10}$/, "Cuma huruf dan angka, maksimal 10 karakter"),
    start_date: z.string().min(1, "Tanggal mulai wajib diisi"),
    end_date: z.string().min(1, "Tanggal selesai wajib diisi"),
    pm_id: z.string().min(1, "Pilih Project Manager"),
    resource_user_ids: z.array(z.number()).min(1, "Pilih minimal satu anggota tim"),
    projected_mandays: z
      .string()
      .trim()
      .refine((v) => v === "" || (Number(v) > 0 && Math.abs(Number(v) * 100 - Math.round(Number(v) * 100)) < 1e-6), "Isi angka lebih dari 0 (maksimal 2 angka di belakang koma), atau kosongkan"),
    test_method: z.enum(["black_box", "grey_box", "white_box"]),
    scope_notes: z.string().max(5000, "Maksimal 5000 karakter"),
    rules_of_engagement: z.string().max(5000, "Maksimal 5000 karakter"),
  })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, {
    path: ["end_date"],
    message: "Tanggal selesai harus setelah tanggal mulai",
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
      notify.success("Template proyek dibuat", { description: "Status Draft. Serahkan ke PM dari halaman detail." });
      navigate(`/projects/${p.project_id}`);
    },
  });

  return (
    <form noValidate onSubmit={handleSubmit((v) => mutation.mutate(v as z.output<typeof schema>))} className="flex flex-col gap-8">
      <PageHeader
        title="Buat Template Proyek"
        description="Isi nama proyek, tanggal, mandays proyeksi, PM, dan anggota tim. Asset yang diuji dan pembagian pentester per asset diisi PM nanti, sesuai batas mandays proyeksi."
        action={<Button type="submit" variant="solid" loading={mutation.isPending}>Simpan sebagai Draft</Button>}
      />

      {mutation.error ? (
        <Alert tone="error" title="Gagal menyimpan template">
          {mutation.error.message}
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6" aria-labelledby="info">
        <h2 id="info" className="text-title-md text-ink">Informasi proyek</h2>
        <FieldGroup>
          <Field label="Nama proyek" error={errors.project_name?.message}>{(f) => <Input {...f} {...register("project_name")} />}</Field>
          <Field label="Nama klien" error={errors.client_name?.message}>{(f) => <Input {...f} {...register("client_name")} />}</Field>
          <Field
            label="Kode proyek"
            error={errors.project_code?.message}
            helper="Dipakai di kode finding, contoh SKD jadi SKD-H-001. Boleh dikosongkan, nanti pakai nomor proyek (P12-H-001)."
          >
            {(f) => <Input placeholder="SKD" maxLength={10} autoComplete="off" className="uppercase" {...f} {...register("project_code")} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tanggal mulai" error={errors.start_date?.message}>{(f) => <Input type="date" {...f} {...register("start_date")} />}</Field>
            <Field label="Tanggal selesai" error={errors.end_date?.message}>{(f) => <Input type="date" {...f} {...register("end_date")} />}</Field>
          </div>
          <Field
            label="Mandays proyeksi"
            helper="Batas total mandays proyek ini. PM tidak boleh mengisi mandays asset lebih dari angka ini. Boleh dikosongkan dulu, PM bisa mengisinya nanti."
            error={errors.projected_mandays?.message}
          >
            {(f) => <Input type="number" inputMode="decimal" min="0" step="0.5" placeholder="Contoh: 20" {...f} {...register("projected_mandays")} />}
          </Field>
          <Field label="Project Manager" error={errors.pm_id?.message}>
            {(f) => (
              <Controller
                control={control}
                name="pm_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id={f.id} aria-invalid={f["aria-invalid"]}><SelectValue placeholder="Pilih Project Manager" /></SelectTrigger>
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
          <h2 id="scope" className="text-title-md text-ink">Ruang lingkup &amp; otorisasi</h2>
          <p className="text-body-sm text-ink-muted">Opsional. Bisa diisi nanti oleh PM dari halaman proyek, dan sebaiknya sudah terisi sebelum Assessment dimulai.</p>
        </div>
        <FieldGroup>
          <Field label="Metode pengujian" helper="Tertulis di kolom Metode pada report.">
            {(f) => (
              <select {...f} className={selectClass} {...register("test_method")}>
                {TEST_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            )}
          </Field>
          <Field
            label="Batasan ruang lingkup"
            error={errors.scope_notes?.message}
            helper="Apa yang boleh dan tidak boleh diuji, mis. hanya staging, tanpa serangan DoS."
          >
            {(f) => <Textarea rows={3} {...f} {...register("scope_notes")} />}
          </Field>
          <Field
            label="Rules of engagement dan otorisasi"
            error={errors.rules_of_engagement?.message}
            helper="Nomor dan tanggal surat izin, penandatangan dari klien, jam pengujian, IP sumber tester, kontak darurat."
          >
            {(f) => <Textarea rows={5} {...f} {...register("rules_of_engagement")} />}
          </Field>
        </FieldGroup>
      </section>

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6" aria-labelledby="team">
        <div>
          <h2 id="team" className="text-title-md text-ink">Anggota tim proyek</h2>
          <p className="text-body-sm text-ink-muted">Orang yang bertugas di proyek ini. PM yang menentukan asset apa saja dan siapa menguji asset yang mana.</p>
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
