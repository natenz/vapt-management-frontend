import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  CATALOG_TYPE_LABEL,
  createCatalog,
  getNvdStatus,
  lookupCve,
  nvdSourceLabel,
  updateCatalog,
  type CatalogVulna,
  type NvdOption,
} from "@/entities/catalog";
import { CvssInput, SEVERITIES } from "@/entities/finding";
import { ASSET_TYPES } from "@/shared/lib/asset-type";
import { cvssBaseScore, cvssRating, normalizeCvssInput, parseCvssVector, ratingSeverity, resolveCvss } from "@/shared/lib/cvss";
import { fmtDate } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";
import {
  CVE_FORMAT_MESSAGE,
  catalogFormDefaults,
  catalogFormSchema,
  isCveId,
  normalizeCveId,
  toCatalogInput,
  type CatalogFormValues,
} from "../model/catalog-form";
import { matchNvdSource, optionKey } from "../model/cvss-source";
import { NvdResults } from "./nvd-results";

const selectClass = "h-10 w-full min-w-0 rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

/** Severity yang disarankan dari skor yang sedang tampil di input CVSS; `null` bila belum ada skor yang sah. */
function suggestedSeverity(vector: string, score: string) {
  const r = resolveCvss(vector, score);
  if (r.kind === "none" || r.kind === "invalid") return null;
  if (r.kind !== "v3") return ratingSeverity(cvssRating(r.score));
  const parsed = parseCvssVector(normalizeCvssInput(r.vector));
  const computed = parsed.ok ? cvssBaseScore(parsed.value) : null;
  return computed === null ? null : ratingSeverity(cvssRating(computed));
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Entri yang diedit; kosong berarti entri baru. Beri `key` per entri supaya isiannya tidak terbawa. */
  entry?: CatalogVulna;
  /** Pentester mengajukan entri yang masih harus di-ACC. */
  proposing?: boolean;
};

/** Tambah, ajukan, atau edit entri katalog, dengan pengambilan CVSS dari NVD berdasarkan ID CVE. */
export function CatalogEntryDialog({ open, onOpenChange, entry, proposing = false }: Props) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    setError,
    clearErrors,
    watch,
    formState: { errors, isSubmitted },
  } = useForm<CatalogFormValues>({ resolver: zodResolver(catalogFormSchema), defaultValues: catalogFormDefaults(entry) });

  const status = useQuery({ queryKey: ["nvd-status"], queryFn: getNvdStatus, enabled: open, retry: false, staleTime: 5 * 60_000 });
  const nvdEnabled = status.data?.enabled === true;
  const lookup = useMutation({ mutationFn: (id: string) => lookupCve(id) });

  const cve = watch("cve_id") ?? "";
  const vector = watch("cvss_vector") ?? "";
  const score = watch("cvss_base_score") ?? "";
  const severity = watch("severity");
  const description = watch("description") ?? "";

  // Hasil hanya berlaku untuk CVE yang sedang tertulis; jawaban untuk ID lama diabaikan.
  const result = lookup.data?.cve_id === normalizeCveId(cve) ? lookup.data : undefined;
  const lookupError = lookup.error && lookup.variables === normalizeCveId(cve) ? lookup.error.message : undefined;
  const match = matchNvdSource({ cve_id: cve, cvss_vector: vector, cvss_base_score: score }, { result, stored: entry, picked });
  const hasCvss = Boolean(vector.trim() || score.trim());
  const suggestion = suggestedSeverity(vector, score);

  const change = { shouldDirty: true, shouldValidate: isSubmitted };
  const applyOption = (o: NvdOption) => {
    setValue("cvss_vector", o.vector, change);
    setValue("cvss_base_score", o.version === "4.0" ? String(o.score) : "", change);
    setPicked(optionKey(o));
  };

  const runLookup = () => {
    const id = normalizeCveId(getValues("cve_id") ?? "");
    if (!isCveId(id)) {
      setError("cve_id", { message: id ? CVE_FORMAT_MESSAGE : "Isi ID CVE dulu, contoh CVE-2021-44228." });
      return;
    }
    clearErrors("cve_id");
    setValue("cve_id", id, change);
    lookup.mutate(id, {
      onSuccess: (res) => {
        const now = getValues();
        if (normalizeCveId(now.cve_id) !== res.cve_id) return;
        // Isian yang sudah sama dengan salah satu penilaian dibiarkan; selain itu pakai urutan pertama dari BE.
        const current = matchNvdSource(now, { result: res, stored: entry, picked });
        if (current) setPicked(current.key);
        else if (res.options[0]) applyOption(res.options[0]);
      },
    });
  };

  const save = useMutation({
    mutationFn: (values: CatalogFormValues) => {
      const body = toCatalogInput(values, matchNvdSource(values, { result: lookup.data, stored: entry, picked })?.source ?? null);
      return entry ? updateCatalog(entry.vulna_id, body) : createCatalog(body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      notify.success(entry ? "Perubahan disimpan" : proposing ? "Pengajuan dikirim, menunggu ACC Tech Lead" : "Ditambahkan ke catalog");
      if (!entry) {
        reset(catalogFormDefaults());
        setPicked(null);
        lookup.reset();
      }
      onOpenChange(false);
    },
  });

  const title = entry ? "Edit entri catalog" : proposing ? "Ajukan ke catalog" : "Tambah ke catalog";
  const intro = entry
    ? "Perubahan berlaku untuk pilihan di form finding. Finding yang sudah dicatat tidak ikut berubah."
    : proposing
      ? "Pengajuan baru muncul sebagai pilihan di form finding setelah disetujui Tech Lead."
      : "Entri baru langsung muncul sebagai pilihan di form finding.";
  const nvdDescription = result?.description ?? "";

  return (
    <Dialog open={open} onOpenChange={(next) => (next || !save.isPending) && onOpenChange(next)}>
      <DialogContent size="lg" className="max-h-[90dvh] overflow-y-auto p-5 sm:p-8">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{intro}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="mt-4 flex min-w-0 flex-col gap-4">
          <FieldGroup>
            <Field label="Judul" error={errors.title?.message}>
              {(f) => <Input {...f} {...register("title")} />}
            </Field>
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 text-button text-ink">Berlaku untuk</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {ASSET_TYPES.map((t) => (
                  <label key={t} className="inline-flex cursor-pointer items-center gap-2 text-body-sm text-ink">
                    <input type="checkbox" value={t} className="size-4 accent-brand focus-ring" {...register("asset_types")} />
                    {CATALOG_TYPE_LABEL[t]}
                  </label>
                ))}
              </div>
              <p className="text-caption text-ink-muted">Kosongkan kalau berlaku untuk semua tipe.</p>
            </fieldset>
            <Field label="CVE ID (opsional)" helper="Kosongkan untuk temuan umum tanpa CVE." error={errors.cve_id?.message}>
              {(f) => (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    {...f}
                    {...register("cve_id", { onChange: () => clearErrors("cve_id") })}
                    className="min-w-0 font-mono sm:flex-1"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="CVE-2021-44228"
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || !nvdEnabled) return;
                      e.preventDefault();
                      runLookup();
                    }}
                  />
                  {nvdEnabled ? (
                    <Button type="button" variant="outline" leadingIcon={<Download />} loading={lookup.isPending} onClick={runLookup}>
                      Ambil dari NVD
                    </Button>
                  ) : null}
                </div>
              )}
            </Field>
            <NvdResults
              pending={lookup.isPending}
              error={lookupError}
              result={result}
              selectedKey={match?.key}
              onPick={applyOption}
              copied={Boolean(nvdDescription) && description.includes(nvdDescription)}
              onCopyDescription={() =>
                setValue("description", description.trim() ? `${description.trimEnd()}\n\n${nvdDescription}` : nvdDescription, change)
              }
            />
            <div className="flex flex-col gap-2">
              <CvssInput
                vector={vector}
                score={score}
                severity={severity}
                vectorError={errors.cvss_vector?.message}
                scoreError={errors.cvss_base_score?.message}
                onVectorChange={(value) => setValue("cvss_vector", value, change)}
                onScoreChange={(value) => setValue("cvss_base_score", value, change)}
              />
              {hasCvss ? (
                <p>
                  <span className="rounded-sm bg-surface-subtle px-2 py-0.5 text-caption text-ink-secondary">
                    {match
                      ? `Dari ${nvdSourceLabel(match.source)}${match.fetchedAt ? `, diambil ${fmtDate(match.fetchedAt)}` : ""}`
                      : picked || entry?.cvss_source
                        ? "Manual (berbeda dari NVD)"
                        : "Manual"}
                  </span>
                </p>
              ) : null}
            </div>
            <Field label="Severity" error={errors.severity?.message}>
              {(f) => (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select className={`${selectClass} sm:flex-1`} defaultValue="" {...f} {...register("severity")}>
                    <option value="" disabled>
                      Pilih severity
                    </option>
                    {SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {suggestion && suggestion !== severity ? (
                    <Button type="button" variant="outline" onClick={() => setValue("severity", suggestion, change)}>
                      {`Pakai saran: ${suggestion}`}
                    </Button>
                  ) : null}
                </div>
              )}
            </Field>
            <Field label="Deskripsi">{(f) => <Textarea {...f} {...register("description")} />}</Field>
            <Field label="Rekomendasi perbaikan">{(f) => <Textarea {...f} {...register("remediation_recommendation")} />}</Field>
          </FieldGroup>
          {save.error ? (
            <Alert tone="error" title="Gagal menyimpan" compact>
              {save.error.message}
            </Alert>
          ) : null}
          <Button type="submit" variant="solid" loading={save.isPending}>
            {!entry && proposing ? "Kirim pengajuan" : "Simpan"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
