import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { APPLICATION_TEXT_FIELDS, canAddEvidence, canDeleteEvidence, canEditFinding, FindingDetailView, findingKind, type Evidence, type Finding } from "@/entities/finding";
import { useAccess, useSession } from "@/entities/session";
import { EDITABLE_STATUSES, findingFormSchema, useFindingFields, type FindingFormValues } from "@/features/edit-finding";
import { Alert } from "@/shared/ui/alert";
import { FieldGroup } from "@/shared/ui/input";
import { findingSession, findingSnapshot, type FindingDraft } from "../../model/sessions";
import { useAutosave, type RegisterSave } from "../../model/use-autosave";
import { ConflictNotice } from "./conflict-notice";
import { Section } from "./details-part";
import { FindingPhotos } from "./finding-photos";
import { PartBody } from "./part-body";

const LABELS: Partial<Record<keyof FindingDraft, string>> = {
  app_name: "APP Name", ip_domain: "IP/DOMAIN", platform: "Platform", object_source: "Object Source", tools: "Tools",
  owasp_mobile_2024: "OWASP Mobile Top 10 2024", device_name: "Device Name", ip_address: "IP", test_scenario: "Test Scenario",
  description: "Description", impact: "Impact", recommendation: "Recommendation", references: "References", cwe: "CWE",
  pentester_note: "Pentester's Note", status: "Pentest Status", status_note: "Reason for closing", catalog_vulna_id: "Catalog entry",
  finding_code: "Finding code", custom_title: "Vulnerability Name", severity: "Severity", cvss_vector: "CVSS vector",
  cvss_base_score: "CVSS score", endpoint: "Endpoint", owasp_category: "OWASP Top 10", cve_ids: "CVE", photos: "Screenshots",
};

const describe = (field: keyof FindingDraft, value: FindingDraft[keyof FindingDraft]) =>
  field === "photos"
    ? (value as FindingDraft["photos"]).map((p, i) => `${i + 1}. ${p.caption || "(no caption)"}`).join("\n")
    : Array.isArray(value) ? value.join(", ") : (value ?? "");

const FORMATTED = APPLICATION_TEXT_FIELDS.map(([key]) => key);

type Props = { finding: Finding; projectStatus: string; onSaved: (finding: Finding) => void; register: RegisterSave };

/** Temuan disunting langsung di sini; tidak ada salinan khusus report. */
export function FindingPart({ finding, projectStatus, ...props }: Props) {
  const access = useAccess();
  const me = useSession((s) => s.user?.sys_user_id);
  const open = EDITABLE_STATUSES.includes(projectStatus);
  if (!open || !canEditFinding(access, finding.pentester_id === me)) {
    return (
      <PartBody>
        <div className="flex flex-col gap-4">
          <Alert tone="info" compact title="You can read this finding, but not edit it." />
          <FindingDetailView finding={finding} assetType={finding.asset?.asset_type} />
        </div>
      </PartBody>
    );
  }
  return (
    <PartBody formatted={findingKind(finding.asset?.asset_type) !== "other"}>
      <FindingEditor
        finding={finding}
        projectStatus={projectStatus}
        canAddPhotos={canAddEvidence(access)}
        canDeletePhoto={(e) => canDeleteEvidence(access, e.uploaded_by === me)}
        {...props}
      />
    </PartBody>
  );
}

function FindingEditor({ finding, projectStatus, onSaved, register, canAddPhotos, canDeletePhoto }: Props & { canAddPhotos: boolean; canDeletePhoto: (e: Evidence) => boolean }) {
  const [session, { draft, conflicts, outside, status, message }] = useAutosave(() => findingSession(finding, onSaved), register);
  useEffect(() => { session.adopt(findingSnapshot(finding)); }, [session, finding]);

  // CVE dan foto disunting langsung di sesi. Kalau ikut di form, tiap ketikan mengembalikan nilai awalnya.
  const { cve_ids: cveIds, photos, ...defaultValues } = draft;
  const form = useForm<FindingFormValues>({ resolver: zodResolver(findingFormSchema), defaultValues, mode: "onChange" });
  const { subscribe, getValues, setValue, trigger, clearErrors } = form;
  useEffect(() => subscribe({ formState: { values: true }, callback: ({ values }) => session.update(values) }), [subscribe, session]);
  // Isian yang diubah orang lain (atau dipilih "Use theirs") dimasukkan ke form; yang lain tidak disentuh.
  useEffect(() => {
    if (outside === 0) return;
    const latest = session.getState().draft;
    for (const key of Object.keys(findingFormSchema.shape) as (keyof FindingFormValues)[]) {
      if (getValues(key) !== latest[key]) setValue(key, latest[key]);
    }
  }, [outside, session, getValues, setValue]);
  // Isian yang diubah lewat tombol (katalog, CVE) tidak memicu pemeriksaan sendiri, jadi pesannya disamakan di sini.
  const invalid = status === "invalid";
  useEffect(() => {
    if (invalid) void trigger(); else clearErrors();
  }, [invalid, message, trigger, clearErrors]);

  const fields = useFindingFields({
    f: finding,
    asset: finding.asset ?? undefined,
    projectStatus,
    form,
    cveIds,
    onCveIds: (cve_ids) => session.update({ cve_ids }),
  });

  return (
    // Kotak teksnya ikut memanjang, jadi yang digulir cuma kolomnya.
    <FieldGroup className="[&_textarea]:field-sizing-content">
      <ConflictNotice draft={draft} conflicts={conflicts} labels={LABELS} describe={describe} formatted={FORMATTED} onResolve={(field, keep) => void session.resolve(field, keep)} />
      {fields.catalogError ? <Alert tone="error" title="Could not load the catalog" compact>{fields.catalogError.message}</Alert> : null}
      {fields.title}
      <div className="grid gap-4 @min-[28rem]:grid-cols-2">
        {fields.code}
        {fields.severity}
      </div>
      {fields.cvss}
      {fields.detailed ? <>
        {fields.status}
        {fields.texts({ cwe: fields.cwe, owasp: fields.owasp, afterDescription: <>{fields.cve}{fields.sources}</>, grow: true })}
        {fields.identity ? <Section title="Affected target">{fields.identity}</Section> : null}
      </> : <>
        {fields.endpoint}
        {fields.cve}
      </>}
      <FindingPhotos
        finding={finding}
        photos={photos}
        onChange={(photos) => session.update({ photos })}
        beforeChange={() => session.flush()}
        onChanged={() => session.refresh()}
        canAdd={canAddPhotos}
        canDelete={canDeletePhoto}
      />
    </FieldGroup>
  );
}
