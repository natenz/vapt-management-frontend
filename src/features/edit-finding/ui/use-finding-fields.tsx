import { useQuery } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { applyFill, applyPick, FieldSourceButtons, catalogAppliesTo, CatalogTitleInput, CvePicker, CwePicker, FillFromCveButton, FillFromCweButton, listCatalog, type CatalogVulna, type SourceTexts } from "@/entities/catalog";
import {
  ApplicationFindingFields,
  canEditFindingCode,
  canEditFindingStatus,
  CvssInput,
  findingKind,
  findingStatusLabel,
  NetworkFindingFields,
  owaspOptions,
  SEVERITIES,
  SeverityBadge,
  suggestOwasp,
  type Finding,
} from "@/entities/finding";
import { useAccess } from "@/entities/session";
import { normalizeAssetType } from "@/shared/lib/asset-type";
import { toSeverityKey } from "@/shared/lib/format";
import { Field, Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import type { FindingAsset, FindingFormValues } from "../model/finding-form";
import { allowedFindingStatuses } from "../model/statuses";

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

type Options = {
  f: Finding;
  asset?: FindingAsset;
  projectStatus: string;
  form: UseFormReturn<FindingFormValues>;
  cveIds: string[];
  onCveIds: (ids: string[]) => void;
};

/**
 * Isian edit temuan, sepotong per isian supaya popup Edit finding dan editor report bisa menyusunnya sendiri. Aturannya
 * (isi dari katalog, CVE, CWE, saran OWASP) sama di keduanya. Penyimpanan ada di pemanggil.
 */
export function useFindingFields({ f, asset, projectStatus, form, cveIds, onCveIds }: Options) {
  const { register, control, setValue, getValues, watch, formState: { errors, isSubmitted } } = form;
  const kind = findingKind(asset?.asset_type);
  const network = kind === "network";
  const application = kind === "mobile" || kind === "application";
  const detailed = network || application;
  const access = useAccess();
  const canEditCode = canEditFindingCode(access);
  const catalog = useQuery({ queryKey: ["catalog", "approved"], queryFn: () => listCatalog({ status: "approved" }) });
  const approvedCatalog = (catalog.data ?? []).filter((c) => !c.status || c.status === "approved");
  const categoryOptions = approvedCatalog.filter((c) => catalogAppliesTo(c, asset?.asset_type));
  const assetKind = normalizeAssetType(asset?.asset_type);
  const owasp = owaspOptions(assetKind);
  const change = (field: keyof FindingFormValues, value: string) => setValue(field, value, { shouldDirty: true, shouldValidate: isSubmitted });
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
    if (typed || !title || approvedCatalog.some((c) => c.title === title)) change("custom_title", selected.title);
  };
  const changeCwe = (value: string) => {
    change("cwe", value);
    const current = getValues("owasp_category");
    if (current && current !== suggested.current) return;
    suggested.current = suggestOwasp(assetKind, value);
    setValue("owasp_category", suggested.current);
  };

  const cve = (
    <Field label="CVE" helper="One or more. The details are shown under Description.">
      {(x) => (
        <CvePicker
          id={x.id}
          value={cveIds}
          onChange={onCveIds}
          canAdd={access.can("catalog", "can_create")}
          assetType={assetKind}
          renderSeverity={(severity, score) => <SeverityBadge severity={toSeverityKey(severity)} count={score ?? undefined} />}
          onPick={(_, cwe) => { if (!getValues("cwe")?.trim() && cwe) changeCwe(`CWE-${cwe}`); }}
        />
      )}
    </Field>
  );
  const cwe = (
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
  const fillTexts = (texts: SourceTexts) => applyFill(texts, (field) => getValues(field) ?? "", change, autoText.current);
  // Tombol per kolom: ketikan sendiri tidak ditimpa, teks sumbernya ditambahkan di bawahnya.
  const pickText = (field: keyof SourceTexts, text: string) => applyPick(field, text, (name) => getValues(name) ?? "", change, autoText.current);
  const fieldAction = (field: keyof SourceTexts, label: string) => (
    <FieldSourceButtons field={field} label={label} cveIds={cveIds} cwe={watch("cwe") ?? ""} onPick={pickText} />
  );
  const sources = (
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

  return {
    kind,
    network,
    application,
    detailed,
    canEditCode,
    catalogError: catalog.error,
    identity: application ? <ApplicationFindingFields section="identity" mobile={kind === "mobile"} register={register} errors={errors} /> : null,
    code: <Field label={network ? "Findings Code" : "Finding code"} error={errors.finding_code?.message} helper={!canEditCode ? "Only the Technical Writer can change the finding code." : undefined}>{(x) => <Input autoComplete="off" readOnly={!canEditCode} {...x} {...register("finding_code")} />}</Field>,
    title: (
      <Field label={detailed ? "Vulnerability Name" : "Finding title"} error={errors.custom_title?.message} helper="Pick from the catalog or type your own title.">
        {(x) => (
          <CatalogTitleInput
            {...x}
            value={watch("custom_title")}
            onChange={(text) => change("custom_title", text)}
            entries={categoryOptions}
            onPick={applyCategory}
            linked={linkedName}
            // Kaitan yang sudah tersimpan tidak bisa dilepas lewat edit (BE tidak menerimanya).
            onUnlink={f.catalog_vulna_id ? undefined : () => setValue("catalog_vulna_id", "", { shouldDirty: true })}
          />
        )}
      </Field>
    ),
    severity: <Field label="Severity">{(x) => <select className={selectClass} {...x} {...register("severity")}>{SEVERITIES.map((v) => <option key={v} value={v}>{v}</option>)}</select>}</Field>,
    cvss: (
      <CvssInput
        vector={watch("cvss_vector") ?? ""}
        score={watch("cvss_base_score") ?? ""}
        severity={watch("severity")}
        legacyText={f.cvss_score}
        vectorError={errors.cvss_vector?.message}
        scoreError={errors.cvss_base_score?.message}
        onVectorChange={(value) => change("cvss_vector", value)}
        onScoreChange={(value) => change("cvss_base_score", value)}
      />
    ),
    status: <>
      <Field label="Pentest Status">{(x) => <select {...x} className={selectClass} {...register("status")}>
        {allowedFindingStatuses(f, projectStatus, access).map((s) => <option key={s} value={s}>{findingStatusLabel(s)}</option>)}
      </select>}</Field>
      {watch("status") === "closed_with_note" ? <Field label="Reason for closing" error={errors.status_note?.message}>{(x) => <Textarea {...x} maxLength={500} {...register("status_note")} readOnly={!canEditFindingStatus(access, projectStatus)} />}</Field> : null}
    </>,
    endpoint: <Field label="Endpoint">{(x) => <Input {...x} {...register("endpoint")} />}</Field>,
    cve,
    cwe,
    owasp: owaspField,
    sources,
    /**
     * Teks temuan. `slots` menentukan apa yang tampil di bawah Description dan di tempat CWE serta OWASP. Toolbar
     * formatnya dipasang pemanggil. `disabled` mengunci kotaknya; `grow` membuatnya memanjang, bukan digulir di dalam.
     */
    texts: ({ cwe: cweSlot, owasp: owaspSlot, ...slots }: { cwe: ReactNode; owasp: ReactNode; afterDescription: ReactNode; disabled?: boolean; grow?: boolean }) => network
      ? <NetworkFindingFields register={register} control={control} errors={errors} cweField={cweSlot} fieldAction={fieldAction} {...slots} />
      : <ApplicationFindingFields section="details" mobile={kind === "mobile"} register={register} control={control} errors={errors} cweField={cweSlot} owaspField={owaspSlot} fieldAction={fieldAction} {...slots} />,
  };
}
