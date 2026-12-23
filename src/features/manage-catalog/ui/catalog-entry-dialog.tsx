import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  CvePicker,
  CwePicker,
  FillFromCveButton,
  FillFromCweButton,
  FieldSourceButtons,
  applyFill,
  applyPick,
  hasSourceText,
  type SourceTexts,
  catalogCves,
  listCves,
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
import { RichTextEditor, RichTextSection } from "@/shared/ui/rich-text";
import { notify } from "@/shared/ui/toast";
import {
  CWE_FORMAT_MESSAGE,
  catalogFormDefaults,
  catalogFormSchema,
  normalizeCveId,
  normalizeCweId,
  toCatalogInput,
  type CatalogFormValues,
} from "../model/catalog-form";
import { matchNvdSource, optionKey } from "../model/cvss-source";
import { NvdResults } from "./nvd-results";

const selectClass = "h-10 w-full min-w-0 rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

/** Kotak teks berformat, beserta kolom sumbernya di CVE dan CWE. */
const TEXT_FIELDS = [
  { name: "description", source: "description", label: "Description" },
  { name: "impact", source: "impact", label: "Impact" },
  { name: "remediation_recommendation", source: "recommendation", label: "Remediation recommendation" },
  { name: "references", source: "references", label: "References" },
] as const;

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
  // Satu daftar CVE: kaitan dari daftar ditambah CVE asal skor. Salah satunya (`cve_id`) jadi sumber CVSS.
  const initialCves = catalogCves(entry ?? {}).map((c) => c.cve_id);
  const [relatedCves, setRelatedCves] = useState(initialCves);
  /** Sumber skor baru dipilih dan penilaiannya belum diambil; `fill` = boleh mengisi CVSS. */
  const [wanted, setWanted] = useState<{ id: string; fill: boolean } | null>(null);
  const [cweFrom, setCweFrom] = useState<{ cve: string; cwe: string } | null>(null);
  /** Vector terakhir yang diisikan dari NVD, supaya tidak dianggap ketikan sendiri. */
  const filledVector = useRef("");
  /** Teks yang diisikan dari CVE atau CWE, supaya bisa diganti tanpa menimpa ketikan. */
  const autoText = useRef(new Map<string, string>());
  const access = useAccess();
  // Pustaka CWE yang sudah disinkronkan menggantikan ketik bebas dengan pilihan.
  const library = useQuery({ queryKey: ["cwes"], queryFn: listCwes, enabled: open, retry: false, staleTime: 5 * 60_000 });
  const hasLibrary = (library.data?.length ?? 0) > 0;
  const {
    register,
    control,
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
  const cveRows = useQuery({ queryKey: ["cves"], queryFn: listCves, enabled: open, retry: false, staleTime: 60_000 });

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
    filledVector.current = o.vector;
    setValue("cvss_vector", o.vector, change);
    setValue("cvss_base_score", "", change);
    setPicked(optionKey(o));
  };

  const fetchScore = (id: string, fill: boolean) =>
    lookup.mutate(id, {
      onSuccess: (res) => {
        const now = getValues();
        if (normalizeCveId(now.cve_id) !== res.cve_id) return;
        // Isian yang sudah sama dengan salah satu penilaian dibiarkan; selain itu pakai urutan pertama dari BE.
        const current = matchNvdSource(now, { result: res, stored: entry, picked });
        if (current) return setPicked(current.key);
        const first = res.options[0];
        if (!first || !fill) return;
        applyOption(first);
        const suggested = suggestedSeverity(first.vector, "");
        if (!now.severity && suggested) setValue("severity", suggested, change);
      },
    });

  // Ditunda lewat state: status NVD bisa belum terbaca saat CVE dipilih.
  useEffect(() => {
    if (!wanted || !nvdEnabled) return;
    setWanted(null);
    fetchScore(wanted.id, wanted.fill);
  }, [wanted, nvdEnabled]);

  /** Pindahkan sumber skor ke satu CVE (atau kosongkan). `explicit` = diminta lewat tombol "Use score". */
  const scoreFrom = (id: string, explicit: boolean) => {
    const now = getValues();
    // Skor ketikan sendiri tidak ditimpa diam-diam: hanya isian kosong atau yang memang berasal dari NVD.
    const fill =
      explicit ||
      !(now.cvss_vector.trim() || now.cvss_base_score.trim()) ||
      now.cvss_vector === filledVector.current ||
      matchNvdSource(now, { result: lookup.data, stored: entry, picked }) !== null;
    clearErrors("cve_id");
    setValue("cve_id", id, change);
    setWanted(id ? { id, fill } : null);
  };

  const changeCves = (next: string[]) => {
    setRelatedCves(next);
    const source = normalizeCveId(getValues("cve_id") ?? "");
    if (source && next.includes(source)) return;
    // Sumber belum ada atau baru dibuang: pakai CVE pertama yang tersisa.
    if (source || next.length > 0) scoreFrom(next[0] ?? "", false);
  };

  const fillFields = (texts: Partial<Record<"title" | "description" | "impact" | "remediation_recommendation" | "references", string>>) =>
    applyFill(texts, (field) => getValues(field) ?? "", (field, text) => setValue(field, text, change), autoText.current);
  const fillFromCve = ({ recommendation, ...texts }: SourceTexts) => fillFields({ ...texts, remediation_recommendation: recommendation });
  const fieldAction = (field: keyof SourceTexts, label: string) => (
    <FieldSourceButtons
      field={field}
      label={label}
      cveIds={relatedCves}
      cwe={hasLibrary ? cwe : ""}
      onPick={(picked, text) =>
        applyPick(picked === "recommendation" ? "remediation_recommendation" : picked, text, (name) => getValues(name) ?? "", (name, value) => setValue(name, value, change), autoText.current)
      }
    />
  );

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
        // Tulisan sendiri tidak ditimpa: hanya kolom kosong atau isian otomatis sebelumnya.
        fillFields({ title: res.title, description: res.description, impact: res.impact, remediation_recommendation: res.recommendation, references: res.references });
      },
    });
  };

  const save = useMutation({
    mutationFn: (values: CatalogFormValues) => {
      const body = {
        ...toCatalogInput(values, matchNvdSource(values, { result: lookup.data, stored: entry, picked })?.source ?? null),
        // CVE asal skor lama yang tidak ada di daftar tetap tersimpan di `cve_id`, tetapi tidak bisa dikaitkan.
        ...(relatedCves.join() !== initialCves.join()
          ? { cve_ids: relatedCves.filter((id) => !(id === entry?.cve_id && !entry.cves?.some((c) => c.cve_id === id) && !cveRows.data?.some((c) => c.cve_id === id))) }
          : {}),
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
        setWanted(null);
        setCweFrom(null);
        filledVector.current = "";
        autoText.current.clear();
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
            <Field label="CWE ID (optional)" error={errors.cwe?.message}>
              {(f) => hasLibrary ? (
                <CwePicker {...f} value={cwe} onChange={(value) => { clearErrors("cwe"); setValue("cwe", value, change); }} />
              ) : (
                <Input
                  {...f}
                  {...register("cwe", { onChange: () => clearErrors("cwe") })}
                  className="min-w-0 font-mono"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="CWE-89"
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || !cweEnabled) return;
                    e.preventDefault();
                    runCweLookup();
                  }}
                />
              )}
            </Field>
            {cweFrom && cwe === cweFrom.cwe ? (
              <p role="status" className="text-caption text-ink-secondary">{`Filled from ${cweFrom.cve} because it was empty.`}</p>
            ) : null}
            <Field label="CVE (optional)" helper="Leave empty for general findings without a CVE." error={errors.cve_id?.message}>
              {(f) => (
                <CvePicker
                  id={f.id}
                  value={relatedCves}
                  onChange={changeCves}
                  canAdd={access.can("catalog", "can_create")}
                  renderSeverity={(s, score) => <SeverityBadge severity={toSeverityKey(s)} count={score ?? undefined} />}
                  scoreSource={normalizeCveId(cve)}
                  onUseScore={(id) => scoreFrom(id, true)}
                  onPick={(picked, n) => {
                    if (getValues("cwe")?.trim() || !n) return;
                    clearErrors("cwe");
                    setValue("cwe", `CWE-${n}`, change);
                    setCweFrom({ cve: picked.cve_id, cwe: `CWE-${n}` });
                  }}
                />
              )}
            </Field>
            {nvdEnabled && normalizeCveId(cve) && !result && !lookup.isPending ? (
              <Button type="button" variant="outline" leadingIcon={<Download />} className="self-start" onClick={() => fetchScore(normalizeCveId(cve), true)}>
                Fetch from NVD
              </Button>
            ) : null}
            <NvdResults
              pending={lookup.isPending}
              error={lookupError}
              result={result}
              selectedKey={match?.key}
              onPick={applyOption}
              copied={Boolean(nvdDescription) && hasSourceText(description, nvdDescription)}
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
            <div className="flex flex-col gap-1.5 empty:hidden">
              <div className="flex flex-wrap items-start gap-2 empty:hidden">
                <FillFromCveButton cveIds={relatedCves} onFill={fillFromCve} />
                {hasLibrary ? (
                  <FillFromCweButton
                    cwe={cwe}
                    onFill={({ recommendation, ...texts }, name) => fillFields({ title: name, ...texts, remediation_recommendation: recommendation })}
                  />
                ) : cweEnabled ? (
                  <Button type="button" variant="outline" leadingIcon={<Download />} loading={cweLookup.isPending} onClick={runCweLookup}>
                    Fill all from CWE
                  </Button>
                ) : null}
              </div>
              {relatedCves.length > 0 || cwe ? <p className="text-caption text-ink-muted">Fills the text fields below. What you typed stays.</p> : null}
              {cweError ? <Alert tone="error" compact title={cweError} /> : null}
              {filled ? (
                <p role="status" className="text-caption text-ink-secondary">
                  {filled.stale
                    ? `CWE cannot be reached. Filled from the copy of ${fmtDate(filled.fetched_at)}.`
                    : `Filled from ${filled.cwe}. Fields you had already written were kept.`}
                </p>
              ) : null}
            </div>
            {/* Popup ini menggulung isinya sendiri; toolbar digeser sebesar padding-nya supaya teks tidak terlihat di atasnya. */}
            <RichTextSection toolbarClassName="-top-5 sm:-top-8">
              {TEXT_FIELDS.map(({ name, source, label }) => (
                <Controller
                  key={name}
                  control={control}
                  name={name}
                  render={({ field, fieldState }) => (
                    <Field label={label} labelMeta={fieldAction(source, label)} error={fieldState.error?.message}>
                      {(f) => <RichTextEditor {...f} ref={field.ref} value={field.value ?? ""} onChange={field.onChange} onBlur={field.onBlur} className="max-h-72 overflow-y-auto" />}
                    </Field>
                  )}
                />
              ))}
            </RichTextSection>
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
