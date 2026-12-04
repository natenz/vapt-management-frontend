import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { CATALOG_TYPE_LABEL, catalogAppliesTo, catalogCvssFormValues, listCatalog } from "@/entities/catalog";
import { createFinding, uploadEvidence, SEVERITIES, FINDING_STATUSES, CvssInput, NetworkFindingFields, networkFindingSchema, networkFindingInput, isNetworkAsset, canEditFindingStatus, toFindingCvssPayload, type Finding } from "@/entities/finding";
import { assetMobilePlatform, assetTypeLabel, type ProjectDetail } from "@/entities/project";
import { normalizeAssetType } from "@/shared/lib/asset-type";
import { useSession } from "@/entities/session";
import { refineCvss } from "@/shared/lib/cvss";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";
import { Textarea } from "@/shared/ui/textarea";
import { ApplicationFindingFields, applicationFindingSchema, applicationFindingInput, findingKind } from "@/entities/finding";

import { EvidenceUploader } from "./evidence-uploader";

const schema = z
  .object({
    ...networkFindingSchema.shape,
    ...applicationFindingSchema.shape,
    status: z.enum(FINDING_STATUSES),
    status_note: z.string().max(500),
    asset_id: z.string().min(1, "Pilih asset"),
    finding_code: z
      .string()
      .trim()
      .max(30, "Kode maksimal 30 karakter")
      .refine((v) => v === "" || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v), "Hanya huruf, angka, titik, garis bawah, dan strip")
      .optional(),
    catalog_vulna_id: z.string().optional(),
    custom_title: z.string().trim().min(1, "Isi judul finding").max(255),
    severity: z.string().optional(),
    // Dua isian CVSS: vector (boleh ditempel) dan skor (hanya untuk v4.0 atau tanpa vector). Panjang vector tidak
    // dipotong di input, jadi batasnya dicek di sini.
    cvss_vector: z.string().max(2000, "Vector CVSS maksimal 2000 karakter"),
    cvss_base_score: z.string(),
    endpoint: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    refineCvss(v, ctx);
    if (v.status === "closed_with_note" && !v.status_note.trim()) ctx.addIssue({ code: "custom", path: ["status_note"], message: "Isi alasan finding ditutup dengan catatan" });
    const fromCatalog = Boolean(v.catalog_vulna_id);
    if (!fromCatalog && !v.severity) ctx.addIssue({ code: "custom", path: ["severity"], message: "Pilih severity" });
  });
type Values = z.infer<typeof schema>;

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

export function CreateFindingForm({ project, onSuccess, onCancel }: {
  project: ProjectDetail;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const id = project.project_id;
  const queryClient = useQueryClient();
  const catalog = useQuery({ queryKey: ["catalog", "approved"], queryFn: () => listCatalog({ status: "approved" }) });
  const approvedCatalog = (catalog.data ?? []).filter((c) => !c.status || c.status === "approved");
  const { register, handleSubmit, setValue, getValues, watch, formState: { errors, isSubmitted } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { status: "open", status_note: "", cvss_vector: "", cvss_base_score: "" },
  });
  const [photos, setPhotos] = useState<File[]>([]);
  const [savedFinding, setSavedFinding] = useState<Finding | null>(null);
  const sessionUser = useSession((s) => s.user);
  // Pentester hanya boleh mencatat temuan di aset yang ditugaskan ke dia (baris mandays).
  const isPentester = sessionUser?.role?.role_name === "pentester";
  const canEditCode = sessionUser?.role?.role_name === "technical_writer";
  const assignedIds = new Set(
    (project.mandays ?? []).filter((m) => m.pentester_id === sessionUser?.sys_user_id).map((m) => m.asset_id),
  );
  const assets = (project.assets ?? []).filter((a) => !isPentester || assignedIds.has(a.assets_id));
  const selectedAssetId = watch("asset_id");
  const selectedAsset = assets.find((a) => String(a.assets_id) === selectedAssetId);
  const assetKind = normalizeAssetType(selectedAsset?.asset_type);
  const categoryOptions = approvedCatalog.filter((c) => catalogAppliesTo(c, assetKind));
  const network = isNetworkAsset(selectedAsset?.asset_type);
  const kind = findingKind(selectedAsset?.asset_type);
  const application = kind === "mobile" || kind === "application";
  const detailed = network || application;
  const canSetStatus = canEditFindingStatus(sessionUser?.role?.role_name ?? "", project.status?.status_name ?? "");

  const mutation = useMutation({
    mutationFn: async (v: Values) => {
      let finding = savedFinding;
      if (!finding) {
        finding = await createFinding(id, {
        asset_id: Number(v.asset_id),
        finding_code: canEditCode ? v.finding_code || undefined : undefined,
        ...(network ? networkFindingInput(v) : application ? applicationFindingInput(v, kind) : {}),
        ...(detailed ? { status: v.status, status_note: v.status === "closed_with_note" ? v.status_note : undefined } : {}),
        catalog_vulna_id: v.catalog_vulna_id ? Number(v.catalog_vulna_id) : undefined,
        custom_title: v.custom_title || undefined,
        severity: v.severity || undefined,
        ...toFindingCvssPayload(v),
        endpoint: v.endpoint || undefined,
        });
        setSavedFinding(finding);
        void queryClient.invalidateQueries({ queryKey: ["findings", id] });
      }
      for (const photo of photos) {
        await uploadEvidence(finding.vulna_id, photo);
        void queryClient.invalidateQueries({ queryKey: ["findings", id] });
        setPhotos((remaining) => remaining.filter((file) => file !== photo));
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["findings", id] });
      notify.success("Finding dicatat");
      onSuccess();
    },
  });

  return (
    <form noValidate onSubmit={handleSubmit((v) => mutation.mutate(v))} className="flex flex-col gap-5">
      {mutation.error ? <Alert tone="error" title="Gagal menyimpan finding">{mutation.error.message}</Alert> : null}
      {savedFinding && mutation.error ? <Alert tone="info" title="Finding sudah tersimpan" compact>Foto yang gagal diunggah masih ada di sini. Klik Coba unggah lagi untuk melanjutkan tanpa membuat finding baru.</Alert> : null}
      <fieldset disabled={mutation.isPending || Boolean(savedFinding)} className="flex min-w-0 flex-col gap-4">
        <FieldGroup>
          <Field label="Asset" error={errors.asset_id?.message} helper={isPentester && assets.length === 0 ? "Belum ada asset yang ditugaskan ke kamu di proyek ini. Minta PM menugaskan lewat Assign Pentester." : "Pilih asset untuk menampilkan field sesuai tipe Mobile, Web/API, atau Network/Infra."}>
            {(f) => (
              <select className={selectClass} defaultValue="" {...f} {...register("asset_id", { onChange: (event) => {
                const asset = assets.find((a) => String(a.assets_id) === event.target.value);
                // Category yang tidak berlaku untuk tipe asset baru dilepas; BE akan menolaknya.
                const category = approvedCatalog.find((c) => String(c.vulna_id) === getValues("catalog_vulna_id"));
                if (category && !catalogAppliesTo(category, asset?.asset_type)) setValue("catalog_vulna_id", "");
                setValue("device_name", isNetworkAsset(asset?.asset_type) ? asset?.asset_name ?? "" : "");
                setValue("ip_address", isNetworkAsset(asset?.asset_type) ? asset?.ip_address ?? "" : "");
                setValue("app_name", asset?.asset_name ?? "");
                setValue("ip_domain", asset?.domain || asset?.ip_address || "");
                setValue("platform", asset && findingKind(asset.asset_type) === "mobile" ? assetMobilePlatform(asset) : "");
                setValue("object_source", "");
                setValue("tools", "");
                setValue("owasp_mobile_2024", "");
                setValue("status", "open");
                setValue("status_note", "");
              } })}>
                <option value="" disabled>Pilih asset</option>
                {assets.map((a) => (
                  <option key={a.assets_id} value={a.assets_id}>
                    {a.asset_name} — {assetTypeLabel(a.asset_type)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {application ? <ApplicationFindingFields section="identity" mobile={kind === "mobile"} register={register} errors={errors} /> : null}
          <Field label="Category" helper={`Pilih kategori dari catalog. Severity, CVSS, deskripsi, dan rekomendasi terisi otomatis dan bisa kamu ubah. Isi judul finding secara terpisah.${assetKind ? ` Yang tampil: entri untuk ${CATALOG_TYPE_LABEL[assetKind]} dan semua tipe.` : ""}`}>
            {(f) => (
              <select className={selectClass} defaultValue="" {...f} {...register("catalog_vulna_id", { onChange: (event) => {
                const selected = approvedCatalog.find((item) => String(item.vulna_id) === event.target.value);
                if (!selected) return;
                setValue("severity", selected.severity, { shouldValidate: true });
                const cvss = catalogCvssFormValues(selected);
                setValue("cvss_vector", cvss.cvss_vector, { shouldValidate: true });
                setValue("cvss_base_score", cvss.cvss_base_score, { shouldValidate: true });
                // Deskripsi dan rekomendasi katalog jadi salinan di temuan, hanya untuk kolom yang masih kosong.
                if (detailed) {
                  if (!getValues("description")?.trim() && selected.description) setValue("description", selected.description);
                  if (!getValues("recommendation")?.trim() && selected.remediation_recommendation) setValue("recommendation", selected.remediation_recommendation);
                }
              } })}>
                <option value="">Tanpa category</option>
                {categoryOptions.map((c) => (<option key={c.vulna_id} value={c.vulna_id}>{c.title} ({c.severity})</option>))}
              </select>
            )}
          </Field>
          <Field label={network ? "Findings Code" : "Kode finding"} error={errors.finding_code?.message} helper="Dibuat otomatis: kode proyek, huruf severity, lalu nomor urut (contoh SKD-H-001). Cuma Technical Writer yang bisa mengubahnya.">
            {(f) => <Input placeholder="Otomatis" autoComplete="off" readOnly={!canEditCode} {...f} {...register("finding_code")} />}
          </Field>
          <Field label={detailed ? "Vulnerability Name" : "Judul finding"} error={errors.custom_title?.message}>{(f) => <Input {...f} {...register("custom_title")} />}</Field>
          {detailed ? <>
            <Field label="Status Pentest" helper={!canSetStatus ? "Status awal Terbuka. Perubahan status mengikuti tahap pengujian proyek." : undefined}>{(f) => <select {...f} className={selectClass} {...register("status")} disabled={!canSetStatus}>
              <option value="open">Terbuka</option><option value="closed">Ditutup</option><option value="closed_with_note">Ditutup dengan catatan</option>
            </select>}</Field>
            {watch("status") === "closed_with_note" ? <Field label="Alasan penutupan" error={errors.status_note?.message}>{(f) => <Textarea {...f} maxLength={500} {...register("status_note")} />}</Field> : null}
          </> : null}
          <Field label="Severity" error={errors.severity?.message}>
            {(f) => (
              <select className={selectClass} defaultValue="" {...f} {...register("severity")}>
                <option value="" disabled>Pilih severity</option>
                {SEVERITIES.map((s) => (<option key={s} value={s}>{s}</option>))}
              </select>
            )}
          </Field>
          <CvssInput
            vector={watch("cvss_vector") ?? ""}
            score={watch("cvss_base_score") ?? ""}
            severity={watch("severity")}
            vectorError={errors.cvss_vector?.message}
            scoreError={errors.cvss_base_score?.message}
            onVectorChange={(value) => setValue("cvss_vector", value, { shouldDirty: true, shouldValidate: isSubmitted })}
            onScoreChange={(value) => setValue("cvss_base_score", value, { shouldDirty: true, shouldValidate: isSubmitted })}
          />
          {network ? <NetworkFindingFields register={register} errors={errors} /> : application ? <ApplicationFindingFields section="details" mobile={kind === "mobile"} register={register} errors={errors} /> : <Field label="Endpoint" helper="Contoh: POST /api/v1/login">{(f) => <Input {...f} {...register("endpoint")} />}</Field>}
        </FieldGroup>
      </fieldset>
      <EvidenceUploader label={detailed ? "Screenshot / Evidence" : undefined} files={photos} onChange={setPhotos} disabled={mutation.isPending} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" onClick={onCancel} disabled={mutation.isPending}>Batal</Button>
        <Button type="submit" variant="solid" loading={mutation.isPending}>{savedFinding ? "Coba unggah lagi" : "Simpan finding"}</Button>
      </div>
    </form>
  );
}
