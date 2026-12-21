import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { applyFill, applyPick, FieldSourceButtons, catalogAppliesTo, CatalogTitleInput, CvePicker, CwePicker, FillFromCveButton, FillFromCweButton, listCatalog, type CatalogVulna, type SourceTexts } from "@/entities/catalog";
import {
  ApplicationFindingFields,
  applicationFindingInput,
  applicationFindingSchema,
  canEditFindingCode,
  canEditFindingStatus,
  CvssInput,
  cvssFormValuesOf,
  deleteEvidence,
  findingKind,
  findingStatusLabel,
  FINDING_STATUSES,
  NetworkFindingFields,
  networkFindingInput,
  networkFindingSchema,
  owaspOptions,
  SEVERITIES,
  SeverityBadge,
  suggestOwasp,
  toFindingCvssUpdate,
  updateFinding,
  uploadEvidence,
  type Evidence,
  type Finding,
} from "@/entities/finding";
import { useAccess } from "@/entities/session";
import type { ProjectDetail } from "@/entities/project";
import { normalizeAssetType } from "@/shared/lib/asset-type";
import { refineCvss } from "@/shared/lib/cvss";
import { toSeverityKey } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";
import { allowedFindingStatuses } from "../model/statuses";
import { EvidenceEditor } from "./evidence-editor";

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";
const editSchema = z.object({
  ...networkFindingSchema.shape,
  ...applicationFindingSchema.shape,
  status: z.enum(FINDING_STATUSES),
  status_note: z.string().max(500),
  catalog_vulna_id: z.string(),
  finding_code: z
    .string()
    .trim()
    .max(30, "Code can be at most 30 characters")
    .refine((v) => v === "" || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v), "Only letters, numbers, dots, underscores and hyphens"),
  custom_title: z.string().trim().min(1, "Title is required").max(255, "Title can be at most 255 characters"),
  severity: z.enum(SEVERITIES),
  cvss_vector: z.string().max(2000, "CVSS vector can be at most 2000 characters"),
  cvss_base_score: z.string(),
  endpoint: z.string(),
  owasp_category: z.string(),
}).superRefine((v, ctx) => {
  refineCvss(v, ctx);
  if (v.status === "closed_with_note" && !v.status_note.trim()) ctx.addIssue({ code: "custom", path: ["status_note"], message: "Enter why the finding is closed with a note" });
});
type EditValues = z.infer<typeof editSchema>;

type EditFindingFormProps = {
  f: Finding;
  onDone: () => void;
  asset?: ProjectDetail["assets"][number];
  projectStatus: string;
  /** Hak tambah foto (create Findings) dan hapus foto, sudah digabung dengan tahap proyek dan pengunggahnya. */
  canAddPhotos: boolean;
  canDeletePhoto: (evidence: Evidence) => boolean;
};

export function EditFindingForm({ f, onDone, asset, projectStatus, canAddPhotos, canDeletePhoto }: EditFindingFormProps) {
  const qc = useQueryClient();
  const kind = findingKind(asset?.asset_type);
  const network = kind === "network";
  const application = kind === "mobile" || kind === "application";
  const detailed = network || application;
  const access = useAccess();
  const canEditCode = canEditFindingCode(access);
  const catalog = useQuery({ queryKey: ["catalog", "approved"], queryFn: () => listCatalog({ status: "approved" }) });
  const approvedCatalog = (catalog.data ?? []).filter((c) => !c.status || c.status === "approved");
  const categoryOptions = approvedCatalog.filter((c) => catalogAppliesTo(c, asset?.asset_type));
  const initialCvss = cvssFormValuesOf(f);
  const { register, handleSubmit, setValue, getValues, watch, formState: { errors, isSubmitted } } = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      ...networkFindingInput(f),
      ...applicationFindingInput(f, kind),
      app_name: f.app_name || asset?.asset_name || "",
      ip_domain: f.ip_domain || asset?.domain || asset?.ip_address || "",
      device_name: f.device_name || asset?.asset_name || "",
      ip_address: f.ip_address || asset?.ip_address || "",
      status: f.status as EditValues["status"],
      status_note: f.status_note ?? "",
      catalog_vulna_id: f.catalog_vulna_id == null ? "" : String(f.catalog_vulna_id),
      finding_code: f.finding_code ?? "",
      custom_title: f.custom_title,
      severity: f.severity as EditValues["severity"],
      ...initialCvss,
      endpoint: f.endpoint ?? "",
      owasp_category: f.owasp_category ?? "",
    },
  });
  const assetKind = normalizeAssetType(asset?.asset_type);
  const owasp = owaspOptions(assetKind);
  const initialCves = (f.cves ?? []).map((c) => c.cve_id);
  const [cveIds, setCveIds] = useState(initialCves);
  // Saran OWASP terakhir: hanya pilihan kosong atau saran sebelumnya yang boleh ditimpa.
  const suggested = useRef("");
  /** Teks yang diisikan otomatis (CVE, CWE); teks tersimpan dan ketikan tidak pernah ditimpa. */
  const autoText = useRef(new Map<string, string>());
  const linkedId = watch("catalog_vulna_id");
  const linked = approvedCatalog.find((c) => String(c.vulna_id) === linkedId);
  // Entri terpasang bisa belum dimuat atau di luar daftar (tipe lain, belum di-ACC): tetap ditampilkan.
  const linkedName = !linkedId ? null
    : linked ? `${linked.title} (${linked.severity})`
      : f.catalog_vulna && String(f.catalog_vulna_id) === linkedId ? `${f.catalog_vulna.title} (${f.catalog_vulna.severity})`
        : `Catalog entry (#${linkedId})`;
  const applyCategory = (selected: CatalogVulna, typed: boolean) => {
    setValue("catalog_vulna_id", String(selected.vulna_id), { shouldDirty: true });
    const title = getValues("custom_title").trim();
    if (typed || !title || approvedCatalog.some((c) => c.title === title)) setValue("custom_title", selected.title, { shouldDirty: true, shouldValidate: isSubmitted });
  };
  const changeCwe = (value: string) => {
    setValue("cwe", value, { shouldDirty: true, shouldValidate: isSubmitted });
    const current = getValues("owasp_category");
    if (current && current !== suggested.current) return;
    suggested.current = suggestOwasp(assetKind, value);
    setValue("owasp_category", suggested.current);
  };
  const watchStatus = watch("status");
  // Foto diantre dan ditandai hapus di form; baru berlaku saat Save, sesudah isian temuan tersimpan.
  const [queued, setQueued] = useState<File[]>([]);
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  // Sesudah isian tersimpan, mengulang Save (Retry upload) hanya melanjutkan foto, tidak menyimpan temuan lagi.
  const [fieldsSaved, setFieldsSaved] = useState(false);
  const save = useMutation({
    mutationFn: async (v: EditValues) => {
      const counts = { added: queued.length, removed: removedIds.length };
      if (!fieldsSaved) {
        await saveFields(v);
        setFieldsSaved(true);
        void qc.invalidateQueries({ queryKey: ["findings", f.project_id] });
      }
      // Unggah dulu, baru hapus: kalau unggahan gagal, foto lama tidak ikut hilang.
      for (const file of queued) {
        try {
          await uploadEvidence(f.vulna_id, file);
        } catch (e) {
          throw new Error(`${file.name}: ${e instanceof Error ? e.message : "Upload failed"}`);
        }
        setQueued((rest) => rest.filter((x) => x !== file));
      }
      for (const id of removedIds) {
        try {
          await deleteEvidence(id);
        } catch (e) {
          const name = (f.evidences ?? []).find((x) => x.evidence_id === id)?.file_name ?? `Photo ${id}`;
          throw new Error(`${name}: ${e instanceof Error ? e.message : "Could not remove the photo"}`);
        }
        setRemovedIds((rest) => rest.filter((x) => x !== id));
      }
      return counts;
    },
    onSuccess: ({ added, removed }) => {
      void qc.invalidateQueries({ queryKey: ["findings", f.project_id] });
      const photos = [added ? `${added} ${added === 1 ? "photo" : "photos"} added` : "", removed ? `${removed} removed` : ""].filter(Boolean).join(", ");
      notify.success(photos ? `Finding updated. ${photos}.` : "Finding updated");
      onDone();
    },
  });
  async function saveFields(v: EditValues) {
    await updateFinding(f.vulna_id, {
      ...(network ? networkFindingInput(v) : application ? applicationFindingInput(v, kind) : {}),
      ...(detailed ? {
        status: v.status !== f.status ? v.status : undefined,
        status_note: v.status === "closed_with_note" && (v.status_note !== (f.status_note ?? "") || v.status !== f.status) ? v.status_note : undefined,
      } : {}),
      catalog_vulna_id: v.catalog_vulna_id && Number(v.catalog_vulna_id) !== f.catalog_vulna_id ? Number(v.catalog_vulna_id) : undefined,
      finding_code: canEditCode ? v.finding_code || undefined : undefined,
      custom_title: v.custom_title,
      severity: v.severity,
      // Hanya bila CVSS berubah, dan selalu keadaan lengkap: menyimpan temuan lama tidak menulis ulang CVSS-nya.
      ...toFindingCvssUpdate(v, initialCvss),
      endpoint: v.endpoint,
      owasp_category: owasp.length > 0 && v.owasp_category !== (f.owasp_category ?? "") ? v.owasp_category : undefined,
      cve_ids: cveIds.join() !== initialCves.join() ? cveIds : undefined,
    });
  }
  const cveField = (
    <Field label="CVE" helper="One or more. The details are shown under Description.">
      {(x) => (
        <CvePicker
          id={x.id}
          value={cveIds}
          onChange={setCveIds}
          canAdd={access.can("catalog", "can_create")}
          assetType={assetKind}
          renderSeverity={(severity, score) => <SeverityBadge severity={toSeverityKey(severity)} count={score ?? undefined} />}
          onPick={(_, cwe) => { if (!getValues("cwe")?.trim() && cwe) changeCwe(`CWE-${cwe}`); }}
        />
      )}
    </Field>
  );
  const cweField = (
    <Field label="CWE" error={errors.cwe?.message}>
      {(x) => <CwePicker {...x} value={watch("cwe") ?? ""} onChange={changeCwe} />}
    </Field>
  );
  const owaspField = owasp.length > 0 ? (
    <Field label="OWASP Top 10">
      {(x) => (
        <select {...x} className={selectClass} {...register("owasp_category")}>
          <option value="">Not classified</option>
          {owasp.map(([code, label]) => <option key={code} value={code}>{code} - {label}</option>)}
        </select>
      )}
    </Field>
  ) : null;
  // Isi teks dari sumber yang dipilih: kosong atau isian otomatis saja yang diganti.
  const fillTexts = (texts: SourceTexts) =>
    applyFill(texts, (field) => getValues(field) ?? "", (field, text) => setValue(field, text, { shouldDirty: true, shouldValidate: isSubmitted }), autoText.current);
  // Tombol per kolom: ketikan sendiri tidak ditimpa, teks sumbernya ditambahkan di bawahnya.
  const pickText = (field: keyof SourceTexts, text: string) =>
    applyPick(field, text, (name) => getValues(name) ?? "", (name, value) => setValue(name, value, { shouldDirty: true, shouldValidate: isSubmitted }), autoText.current);
  const fieldAction = (field: keyof SourceTexts, label: string) => (
    <FieldSourceButtons field={field} label={label} cveIds={cveIds} cwe={watch("cwe") ?? ""} onPick={pickText} />
  );
  const sourceButtons = (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-start gap-2">
        <FillFromCveButton cveIds={cveIds} onFill={fillTexts} />
        <FillFromCweButton cwe={watch("cwe") ?? ""} onFill={fillTexts} />
      </div>
      {cveIds.length > 0 || watch("cwe") ? (
        <p className="text-caption text-ink-muted">Fills the description, impact, recommendation, and references. What you typed stays.</p>
      ) : null}
    </div>
  );
  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="flex w-full flex-col gap-3">
      {save.error ? <Alert tone="error" title="Could not save changes" compact>{save.error.message}</Alert> : null}
      {fieldsSaved && save.error ? <Alert tone="info" title="The finding is already saved" compact>Photos that failed are still here. Click Retry upload to continue without saving the finding again.</Alert> : null}
      {catalog.error ? <Alert tone="error" title="Could not load the catalog" compact>{catalog.error.message}</Alert> : null}
      <fieldset disabled={save.isPending || fieldsSaved} className="flex min-w-0 flex-col gap-3">
      {application ? <ApplicationFindingFields section="identity" mobile={kind === "mobile"} register={register} errors={errors} /> : null}
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <Field label={network ? "Findings Code" : "Finding code"} error={errors.finding_code?.message} helper={!canEditCode ? "Only the Technical Writer can change the finding code." : undefined}>{(x) => <Input autoComplete="off" readOnly={!canEditCode} {...x} {...register("finding_code")} />}</Field>
        <Field label={detailed ? "Vulnerability Name" : "Finding title"} error={errors.custom_title?.message} helper="Pick from the catalog or type your own title.">
          {(x) => (
            <CatalogTitleInput
              {...x}
              value={watch("custom_title")}
              onChange={(text) => setValue("custom_title", text, { shouldDirty: true, shouldValidate: isSubmitted })}
              entries={categoryOptions}
              onPick={applyCategory}
              linked={linkedName}
              // Kaitan yang sudah tersimpan tidak bisa dilepas lewat edit (BE tidak menerimanya).
              onUnlink={f.catalog_vulna_id ? undefined : () => setValue("catalog_vulna_id", "", { shouldDirty: true })}
            />
          )}
        </Field>
      </div>
      <Field label="Severity">{(x) => <select className={selectClass} {...x} {...register("severity")}>{SEVERITIES.map((v) => <option key={v} value={v}>{v}</option>)}</select>}</Field>
      <CvssInput
        vector={watch("cvss_vector") ?? ""}
        score={watch("cvss_base_score") ?? ""}
        severity={watch("severity")}
        legacyText={f.cvss_score}
        vectorError={errors.cvss_vector?.message}
        scoreError={errors.cvss_base_score?.message}
        onVectorChange={(value) => setValue("cvss_vector", value, { shouldDirty: true, shouldValidate: isSubmitted })}
        onScoreChange={(value) => setValue("cvss_base_score", value, { shouldDirty: true, shouldValidate: isSubmitted })}
      />
      {detailed ? <>
        <Field label="Pentest Status">{(x) => <select {...x} className={selectClass} {...register("status")}>
          {allowedFindingStatuses(f, projectStatus, access).map((s) => <option key={s} value={s}>{findingStatusLabel(s)}</option>)}
        </select>}</Field>
        {watchStatus === "closed_with_note" ? <Field label="Reason for closing" error={errors.status_note?.message}>{(x) => <Textarea {...x} maxLength={500} {...register("status_note")} readOnly={!canEditFindingStatus(access, projectStatus)} />}</Field> : null}
        {network ? <NetworkFindingFields register={register} errors={errors} cweField={cweField} afterDescription={<>{cveField}{sourceButtons}</>} fieldAction={fieldAction} /> : <ApplicationFindingFields section="details" mobile={kind === "mobile"} register={register} errors={errors} cweField={cweField} owaspField={owaspField} afterDescription={<>{cveField}{sourceButtons}</>} fieldAction={fieldAction} />}
      </> : <>
        <Field label="Endpoint">{(x) => <Input {...x} {...register("endpoint")} />}</Field>
        {cveField}
      </>}
      </fieldset>
      <EvidenceEditor
        evidences={f.evidences ?? []}
        removedIds={removedIds}
        queued={queued}
        canAdd={canAddPhotos}
        canDelete={canDeletePhoto}
        disabled={save.isPending}
        onQueue={(files) => setQueued((rest) => [...rest, ...files])}
        onUnqueue={(index) => setQueued((rest) => rest.filter((_, i) => i !== index))}
        onRemove={(id) => setRemovedIds((rest) => [...rest, id])}
        onUndo={(id) => setRemovedIds((rest) => rest.filter((x) => x !== id))}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="solid" loading={save.isPending}>{fieldsSaved ? "Retry upload" : "Save"}</Button>
        <Button type="button" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
