import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { CATALOG_TYPE_LABEL, applyFill, applyPick, FieldSourceButtons, catalogAppliesTo, catalogCvssFormValues, listCatalog, CvePicker, CwePicker, CatalogTitleInput, FillFromCveButton, FillFromCweButton, type CatalogVulna, type Cve, type SourceTexts } from "@/entities/catalog";
import { createFinding, uploadEvidence, SEVERITIES, FINDING_STATUSES, CvssInput, NetworkFindingFields, networkFindingSchema, networkFindingInput, isNetworkAsset, canEditFindingStatus, canEditFindingCode, toFindingCvssPayload, type Finding } from "@/entities/finding";
import { assetMobilePlatform, assetTypeLabel, type ProjectDetail } from "@/entities/project";
import { normalizeAssetType } from "@/shared/lib/asset-type";
import { useAccess, useSession } from "@/entities/session";
import { refineCvss } from "@/shared/lib/cvss";
import { toSeverityKey } from "@/shared/lib/format";
import { plainText } from "@/shared/lib/rich-text";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { RichTextSection } from "@/shared/ui/rich-text";
import { notify } from "@/shared/ui/toast";
import { Textarea } from "@/shared/ui/textarea";
import { ApplicationFindingFields, applicationFindingSchema, applicationFindingInput, findingKind, owaspOptions, suggestOwasp, SeverityBadge } from "@/entities/finding";

import { EvidenceUploader } from "./evidence-uploader";

const schema = z
  .object({
    ...networkFindingSchema.shape,
    ...applicationFindingSchema.shape,
    status: z.enum(FINDING_STATUSES),
    status_note: z.string().max(500),
    asset_id: z.string().min(1, "Select asset"),
    finding_code: z
      .string()
      .trim()
      .max(30, "Code can be at most 30 characters")
      .refine((v) => v === "" || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v), "Only letters, numbers, dots, underscores and hyphens")
      .optional(),
    catalog_vulna_id: z.string().optional(),
    custom_title: z.string().trim().min(1, "Enter the finding title").max(255),
    severity: z.string().optional(),
    // Dua isian CVSS: vector (boleh ditempel) dan skor (hanya untuk v4.0 atau tanpa vector). Panjang vector tidak
    // dipotong di input, jadi batasnya dicek di sini.
    cvss_vector: z.string().max(2000, "CVSS vector can be at most 2000 characters"),
    cvss_base_score: z.string(),
    endpoint: z.string().optional(),
    owasp_category: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    refineCvss(v, ctx);
    if (v.status === "closed_with_note" && !v.status_note.trim()) ctx.addIssue({ code: "custom", path: ["status_note"], message: "Enter why the finding is closed with a note" });
    const fromCatalog = Boolean(v.catalog_vulna_id);
    if (!fromCatalog && !v.severity) ctx.addIssue({ code: "custom", path: ["severity"], message: "Select severity" });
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
  const { register, control, handleSubmit, setValue, getValues, watch, formState: { errors, isSubmitted } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { status: "open", status_note: "", cvss_vector: "", cvss_base_score: "", custom_title: "" },
  });
  const [photos, setPhotos] = useState<File[]>([]);
  const [cveIds, setCveIds] = useState<string[]>([]);
  // Saran OWASP terakhir: hanya pilihan kosong atau saran sebelumnya yang boleh ditimpa.
  const suggested = useRef("");
  /** Teks yang diisikan otomatis (katalog, CVE, CWE), supaya bisa diganti tanpa menimpa ketikan. */
  const autoText = useRef(new Map<string, string>());
  const [savedFinding, setSavedFinding] = useState<Finding | null>(null);
  const sessionUser = useSession((s) => s.user);
  const access = useAccess();
  // Pentester hanya memilih asset yang ditugaskan kepadanya (baris mandays). Hanya pentester yang bisa ditugaskan ke
  // asset, jadi role lain yang dicentang mencatat temuan memilih dari semua asset.
  const onlyMyAssets = sessionUser?.role?.role_name === "pentester";
  const canEditCode = canEditFindingCode(access);
  const assignedIds = new Set(
    (project.mandays ?? []).filter((m) => m.pentester_id === sessionUser?.sys_user_id).map((m) => m.asset_id),
  );
  const assets = (project.assets ?? []).filter((a) => !onlyMyAssets || assignedIds.has(a.assets_id));
  const selectedAssetId = watch("asset_id");
  const selectedAsset = assets.find((a) => String(a.assets_id) === selectedAssetId);
  const assetKind = normalizeAssetType(selectedAsset?.asset_type);
  const categoryOptions = approvedCatalog.filter((c) => catalogAppliesTo(c, assetKind));
  const network = isNetworkAsset(selectedAsset?.asset_type);
  const kind = findingKind(selectedAsset?.asset_type);
  const application = kind === "mobile" || kind === "application";
  const detailed = network || application;
  const canSetStatus = canEditFindingStatus(access, project.status?.status_name ?? "");
  const owasp = owaspOptions(assetKind);

  const suggestFor = (cwe: string) => {
    const current = getValues("owasp_category") ?? "";
    if (current && current !== suggested.current) return;
    suggested.current = suggestOwasp(assetKind, cwe);
    setValue("owasp_category", suggested.current);
  };
  const changeCwe = (value: string) => {
    setValue("cwe", value, { shouldDirty: true, shouldValidate: isSubmitted });
    suggestFor(value);
  };
  const linkedId = watch("catalog_vulna_id");
  const linked = approvedCatalog.find((c) => String(c.vulna_id) === linkedId);
  const applyCategory = (selected: CatalogVulna, typed: boolean) => {
    const change = { shouldDirty: true, shouldValidate: isSubmitted };
    setValue("catalog_vulna_id", String(selected.vulna_id), change);
    // Judul yang ditulis sendiri tidak ditimpa; kata cari, isian kosong, atau judul dari katalog diganti.
    const title = getValues("custom_title")?.trim() ?? "";
    if (typed || !title || approvedCatalog.some((c) => c.title === title)) setValue("custom_title", selected.title, change);
    setValue("severity", selected.severity, { shouldValidate: true });
    const cvss = catalogCvssFormValues(selected);
    setValue("cvss_vector", cvss.cvss_vector, { shouldValidate: true });
    setValue("cvss_base_score", cvss.cvss_base_score, { shouldValidate: true });
    // Teks katalog jadi salinan di temuan, hanya untuk kolom yang masih kosong.
    if (detailed) {
      const fromCatalog = [
        ["description", selected.description],
        ["recommendation", selected.remediation_recommendation],
        ["impact", selected.impact],
        ["references", selected.references],
        ["cwe", selected.cwe],
      ] as const;
      for (const [field, text] of fromCatalog) {
        if (text && !plainText(getValues(field) ?? "").trim()) {
          setValue(field, text);
          autoText.current.set(field, text);
        }
      }
      suggestFor(getValues("cwe") ?? "");
    }
    if (cveIds.length === 0 && selected.cves?.length) setCveIds(selected.cves.filter((c) => catalogAppliesTo(c, assetKind)).map((c) => c.cve_id));
  };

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
        owasp_category: owaspOptions(assetKind).length > 0 ? v.owasp_category || undefined : undefined,
        cve_ids: cveIds.length > 0 ? cveIds : undefined,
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
      notify.success("Finding recorded");
      onSuccess();
    },
  });

  const cveField = (
    <Field label="CVE" helper="One or more. The details are shown under Description.">
      {(f) => (
        <CvePicker
          id={f.id}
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
      {(f) => <CwePicker {...f} value={watch("cwe") ?? ""} onChange={changeCwe} />}
    </Field>
  );
  const owaspField = owasp.length > 0 ? (
    <Field label="OWASP Top 10" helper={watch("owasp_category") && watch("owasp_category") === suggested.current ? "Suggested from the CWE. Change it if needed." : undefined}>
      {(f) => (
        <select {...f} className={selectClass} {...register("owasp_category")}>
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

  const locked = mutation.isPending || Boolean(savedFinding);
  const texts = { register, control, errors, disabled: locked, cweField, fieldAction, afterDescription: <>{cveField}{sourceButtons}</> };

  return (
    <form noValidate onSubmit={handleSubmit((v) => mutation.mutate(v))} className="flex flex-col gap-5">
      {mutation.error ? <Alert tone="error" title="Could not save the finding">{mutation.error.message}</Alert> : null}
      {savedFinding && mutation.error ? <Alert tone="info" title="The finding is already saved" compact>Photos that failed to upload are still here. Click Retry upload to continue without creating a new finding.</Alert> : null}
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4">
        <FieldGroup>
          <Field label="Asset" error={errors.asset_id?.message} helper={onlyMyAssets && assets.length === 0 ? "No asset is assigned to you in this project yet. Ask the PM to assign you through Assign Pentester." : "Select an asset to show the fields for Mobile, Web/API, or Network/Infra."}>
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
                setValue("owasp_category", "");
                suggested.current = "";
                // CVE yang tidak berlaku untuk tipe asset baru dilepas; BE akan menolaknya.
                const listed = queryClient.getQueryData<Cve[]>(["cves"]) ?? [];
                setCveIds((ids) => ids.filter((cveId) => catalogAppliesTo(listed.find((c) => c.cve_id === cveId) ?? {}, asset?.asset_type)));
                setValue("status", "open");
                setValue("status_note", "");
              } })}>
                <option value="" disabled>Select asset</option>
                {assets.map((a) => (
                  <option key={a.assets_id} value={a.assets_id}>
                    {a.asset_name} — {assetTypeLabel(a.asset_type)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {application ? <ApplicationFindingFields section="identity" mobile={kind === "mobile"} register={register} errors={errors} /> : null}
          <Field label={detailed ? "Vulnerability Name" : "Finding title"} error={errors.custom_title?.message} helper={`Pick from the catalog to fill severity, CVSS, and the text fields, or type your own title.${assetKind ? ` Showing: entries for ${CATALOG_TYPE_LABEL[assetKind]} and all types.` : ""}`}>
            {(f) => (
              <CatalogTitleInput
                {...f}
                value={watch("custom_title") ?? ""}
                onChange={(text) => setValue("custom_title", text, { shouldDirty: true, shouldValidate: isSubmitted })}
                entries={categoryOptions}
                onPick={applyCategory}
                linked={linked ? `${linked.title} (${linked.severity})` : null}
                onUnlink={() => setValue("catalog_vulna_id", "", { shouldDirty: true })}
              />
            )}
          </Field>
          <Field label={network ? "Findings Code" : "Finding code"} error={errors.finding_code?.message} helper="Generated automatically: project code, severity letter, then a sequence number (e.g. SKD-H-001). Only the Technical Writer can change it.">
            {(f) => <Input placeholder="Automatic" autoComplete="off" readOnly={!canEditCode} {...f} {...register("finding_code")} />}
          </Field>
          {detailed ? <>
            <Field label="Pentest Status" helper={!canSetStatus ? "The initial status is Open. Status changes follow the project's testing stage." : undefined}>{(f) => <select {...f} className={selectClass} {...register("status")} disabled={!canSetStatus}>
              <option value="open">Open</option><option value="closed">Closed</option><option value="closed_with_note">Closed with note</option>
            </select>}</Field>
            {watch("status") === "closed_with_note" ? <Field label="Reason for closing" error={errors.status_note?.message}>{(f) => <Textarea {...f} maxLength={500} {...register("status_note")} />}</Field> : null}
          </> : null}
          <Field label="Severity" error={errors.severity?.message}>
            {(f) => (
              <select className={selectClass} defaultValue="" {...f} {...register("severity")}>
                <option value="" disabled>Select severity</option>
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
          {network ? <RichTextSection toolbarClassName="-top-0.5"><NetworkFindingFields {...texts} /></RichTextSection>
            : application ? <RichTextSection toolbarClassName="-top-0.5"><ApplicationFindingFields section="details" mobile={kind === "mobile"} owaspField={owaspField} {...texts} /></RichTextSection>
            : <>
              <Field label="Endpoint" helper="Example: POST /api/v1/login">{(f) => <Input {...f} {...register("endpoint")} />}</Field>
              {cveField}
            </>}
        </FieldGroup>
      </fieldset>
      <EvidenceUploader label={detailed ? "Screenshot / Evidence" : undefined} files={photos} onChange={setPhotos} disabled={mutation.isPending} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" onClick={onCancel} disabled={mutation.isPending}>Cancel</Button>
        <Button type="submit" variant="solid" loading={mutation.isPending}>{savedFinding ? "Retry upload" : "Save finding"}</Button>
      </div>
    </form>
  );
}
