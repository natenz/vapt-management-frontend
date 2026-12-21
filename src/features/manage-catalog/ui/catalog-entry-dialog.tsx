import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  CvePicker,
  CwePicker,
  listCwes,
  CATALOG_TYPE_LABEL,
  createCatalog,
  getCweStatus,
  getNvdStatus,
  lookupCve,
  lookupCwe,
  nvdSourceLabel,
  updateCatalog,
  type CatalogVulna,
  type NvdOption,
} from "@/entities/catalog";
import { CvssInput, SeverityBadge, SEVERITIES } from "@/entities/finding";
import { useAccess } from "@/entities/session";
import { ASSET_TYPES } from "@/shared/lib/asset-type";
import { cvssBaseScore, cvssRating, normalizeCvssInput, parseCvssVector, ratingSeverity, resolveCvss } from "@/shared/lib/cvss";
import { fmtDate, toSeverityKey } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";
import {
  CVE_FORMAT_MESSAGE,
  CWE_FORMAT_MESSAGE,
  catalogFormDefaults,
  catalogFormSchema,
  isCveId,
  normalizeCveId,
  normalizeCweId,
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
  if (r.kind === "manual") return ratingSeverity(cvssRating(r.score));
  const parsed = parseCvssVector(normalizeCvssInput(r.vector));
  return parsed.ok ? ratingSeverity(cvssRating(cvssBaseScore(parsed.value))) : null;
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Entri yang diedit; kosong berarti entri baru. Beri `key` per entri supaya isiannya tidak terbawa. */
  entry?: CatalogVulna;
  /** Pentester mengajukan entri yang masih harus di-ACC. */
  proposing?: boolean;
  /** Entri baru yang dibuka dari pustaka CWE sudah membawa CWE-nya. */
  initialCwe?: string;
};

/** Tambah, ajukan, atau edit entri katalog; teks bisa diisi dari CWE dan CVSS diambil dari NVD. */
export function CatalogEntryDialog({ open, onOpenChange, entry, proposing = false, initialCwe }: Props) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string | null>(null);
  const storedCves = (entry?.cves ?? []).map((c) => c.cve_id);
  const [relatedCves, setRelatedCves] = useState(storedCves);
  const access = useAccess();
  // Pustaka CWE yang sudah disinkronkan menggantikan ketik bebas dengan pilihan.
  const library = useQuery({ queryKey: ["cwes"], queryFn: listCwes, enabled: open, retry: false, staleTime: 5 * 60_000 });
  const hasLibrary = (library.data?.length ?? 0) > 0;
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
  } = useForm<CatalogFormValues>({
    resolver: zodResolver(catalogFormSchema),
    defaultValues: { ...catalogFormDefaults(entry), ...(initialCwe && !entry ? { cwe: initialCwe } : {}) },
  });

  const status = useQuery({ queryKey: ["nvd-status"], queryFn: getNvdStatus, enabled: open, retry: false, staleTime: 5 * 60_000 });
  const nvdEnabled = status.data?.enabled === true;
  const lookup = useMutation({ mutationFn: (id: string) => lookupCve(id) });
  const cweStatus = useQuery({ queryKey: ["cwe-status"], queryFn: getCweStatus, enabled: open, retry: false, staleTime: 5 * 60_000 });
  const cweEnabled = cweStatus.data?.enabled === true;
  const cweLookup = useMutation({ mutationFn: (id: string) => lookupCwe(id) });

  const cve = watch("cve_id") ?? "";
  const vector = watch("cvss_vector") ?? "";
  const score = watch("cvss_base_score") ?? "";
  const severity = watch("severity");
  const description = watch("description") ?? "";
  const cwe = watch("cwe") ?? "";
  // Pesan hanya berlaku untuk CWE yang sedang tertulis.
  const filled = cweLookup.data?.cwe === normalizeCweId(cwe) ? cweLookup.data : undefined;
  const cweError = cweLookup.error && cweLookup.variables === normalizeCweId(cwe) ? cweLookup.error.message : undefined;

  // Hasil hanya berlaku untuk CVE yang sedang tertulis; jawaban untuk ID lama diabaikan.
  const result = lookup.data?.cve_id === normalizeCveId(cve) ? lookup.data : undefined;
  const lookupError = lookup.error && lookup.variables === normalizeCveId(cve) ? lookup.error.message : undefined;
  const match = matchNvdSource({ cve_id: cve, cvss_vector: vector, cvss_base_score: score }, { result, stored: entry, picked });
  const hasCvss = Boolean(vector.trim() || score.trim());
  const suggestion = suggestedSeverity(vector, score);

  const change = { shouldDirty: true, shouldValidate: isSubmitted };
  const applyOption = (o: NvdOption) => {
    setValue("cvss_vector", o.vector, change);
    setValue("cvss_base_score", "", change);
    setPicked(optionKey(o));
  };

  const runLookup = () => {
    const id = normalizeCveId(getValues("cve_id") ?? "");
    if (!isCveId(id)) {
      setError("cve_id", { message: id ? CVE_FORMAT_MESSAGE : "Enter a CVE ID first, e.g. CVE-2021-44228." });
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

  const runCweLookup = () => {
    const id = normalizeCweId(getValues("cwe") ?? "");
    if (!id) {
      setError("cwe", { message: CWE_FORMAT_MESSAGE });
      return;
    }
    clearErrors("cwe");
    setValue("cwe", id, change);
    cweLookup.mutate(id, {
      onSuccess: (res) => {
        const now = getValues();
        if (normalizeCweId(now.cwe ?? "") !== res.cwe) return;
        // Tulisan sendiri tidak ditimpa: hanya kolom yang masih kosong.
        const texts = [
          ["title", res.title],
          ["description", res.description],
          ["impact", res.impact],
          ["remediation_recommendation", res.recommendation],
          ["references", res.references],
        ] as const;
        for (const [field, text] of texts) {
          if (text && !now[field]?.trim()) setValue(field, text, change);
        }
      },
    });
  };

  const save = useMutation({
    mutationFn: (values: CatalogFormValues) => {
      const body = {
        ...toCatalogInput(values, matchNvdSource(values, { result: lookup.data, stored: entry, picked })?.source ?? null),
        ...(relatedCves.join() !== storedCves.join() ? { cve_ids: relatedCves } : {}),
      };
      return entry ? updateCatalog(entry.vulna_id, body) : createCatalog(body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      // Jumlah "In catalog" di pustaka CWE ikut berubah.
      void queryClient.invalidateQueries({ queryKey: ["cwes"] });
      void queryClient.invalidateQueries({ queryKey: ["cwe"] });
      notify.success(entry ? "Changes saved" : proposing ? "Submission sent, waiting for Tech Lead approval" : "Added to catalog");
      if (!entry) {
        reset(catalogFormDefaults());
        setPicked(null);
        setRelatedCves([]);
        lookup.reset();
        cweLookup.reset();
      }
      onOpenChange(false);
    },
  });

  const title = entry ? "Edit catalog entry" : proposing ? "Propose to catalog" : "Add to catalog";
  const intro = entry
    ? "Changes apply to the choices in the finding form. Findings already recorded do not change."
    : proposing
      ? "A new submission shows up in the finding form after the Tech Lead approves it."
      : "New entries show up in the finding form right away.";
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
            <Field label="Title" error={errors.title?.message}>
              {(f) => <Input {...f} {...register("title")} />}
            </Field>
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 text-button text-ink">Applies to</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {ASSET_TYPES.map((t) => (
                  <label key={t} className="inline-flex cursor-pointer items-center gap-2 text-body-sm text-ink">
                    <input type="checkbox" value={t} className="size-4 accent-brand focus-ring" {...register("asset_types")} />
                    {CATALOG_TYPE_LABEL[t]}
                  </label>
                ))}
              </div>
              <p className="text-caption text-ink-muted">Leave empty if it applies to all types.</p>
            </fieldset>
            <Field label="CWE ID (optional)" helper="Fill from CWE copies the weakness text into the fields that are still empty." error={errors.cwe?.message}>
              {(f) => hasLibrary ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <div className="min-w-0 sm:flex-1">
                    <CwePicker {...f} value={cwe} onChange={(value) => { clearErrors("cwe"); setValue("cwe", value, change); }} />
                  </div>
                  {cweEnabled && cwe ? (
                    <Button type="button" variant="outline" leadingIcon={<Download />} loading={cweLookup.isPending} onClick={runCweLookup}>
                      Fill from CWE
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    {...f}
                    {...register("cwe", { onChange: () => clearErrors("cwe") })}
                    className="min-w-0 font-mono sm:flex-1"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="CWE-89"
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || !cweEnabled) return;
                      e.preventDefault();
                      runCweLookup();
                    }}
                  />
                  {cweEnabled ? (
                    <Button type="button" variant="outline" leadingIcon={<Download />} loading={cweLookup.isPending} onClick={runCweLookup}>
                      Fill from CWE
                    </Button>
                  ) : null}
                </div>
              )}
            </Field>
            {cweError ? <Alert tone="error" compact title={cweError} /> : null}
            {filled ? (
              <p role="status" className="text-caption text-ink-secondary">
                {filled.stale
                  ? `CWE cannot be reached. Filled from the copy of ${fmtDate(filled.fetched_at)}.`
                  : `Filled from ${filled.cwe}. Fields you had already written were kept.`}
              </p>
            ) : null}
            <Field label="Related CVE (optional)" helper="CVEs from the CVE list that belong to this entry.">
              {(f) => (
                <CvePicker
                  id={f.id}
                  value={relatedCves}
                  onChange={setRelatedCves}
                  canAdd={access.can("catalog", "can_create")}
                  renderSeverity={(s, score) => <SeverityBadge severity={toSeverityKey(s)} count={score ?? undefined} />}
                />
              )}
            </Field>
            <Field label="CVE ID (optional)" helper="Leave empty for general findings without a CVE." error={errors.cve_id?.message}>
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
                      Fetch from NVD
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
                      ? `From ${nvdSourceLabel(match.source)}${match.fetchedAt ? `, fetched ${fmtDate(match.fetchedAt)}` : ""}`
                      : picked || entry?.cvss_source
                        ? "Manual (differs from NVD)"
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
                      Select severity
                    </option>
                    {SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {suggestion && suggestion !== severity ? (
                    <Button type="button" variant="outline" onClick={() => setValue("severity", suggestion, change)}>
                      {`Use suggestion: ${suggestion}`}
                    </Button>
                  ) : null}
                </div>
              )}
            </Field>
            <Field label="Description">{(f) => <Textarea {...f} {...register("description")} />}</Field>
            <Field label="Impact" error={errors.impact?.message}>{(f) => <Textarea {...f} {...register("impact")} />}</Field>
            <Field label="Remediation recommendation">{(f) => <Textarea {...f} {...register("remediation_recommendation")} />}</Field>
            <Field label="References" error={errors.references?.message}>{(f) => <Textarea {...f} {...register("references")} />}</Field>
          </FieldGroup>
          {save.error ? (
            <Alert tone="error" title="Could not save" compact>
              {save.error.message}
            </Alert>
          ) : null}
          <Button type="submit" variant="solid" loading={save.isPending}>
            {!entry && proposing ? "Send submission" : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
