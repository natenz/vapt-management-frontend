import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  applicationFindingInput,
  cvssFormValuesOf,
  deleteEvidence,
  networkFindingInput,
  toFindingCvssUpdate,
  updateFinding,
  uploadEvidence,
  type Evidence,
  type Finding,
} from "@/entities/finding";
import { findingCveIds, findingFormSchema, findingFormValues, useFindingFields, type FindingAsset, type FindingFormValues } from "@/features/edit-finding";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { RichTextSection } from "@/shared/ui/rich-text";
import { notify } from "@/shared/ui/toast";
import { EvidenceEditor } from "./evidence-editor";

type EditFindingFormProps = {
  f: Finding;
  onDone: () => void;
  asset?: FindingAsset;
  projectStatus: string;
  /** Hak tambah foto (create Findings) dan hapus foto, sudah digabung dengan tahap proyek dan pengunggahnya. */
  canAddPhotos: boolean;
  canDeletePhoto: (evidence: Evidence) => boolean;
};

export function EditFindingForm({ f, onDone, asset, projectStatus, canAddPhotos, canDeletePhoto }: EditFindingFormProps) {
  const qc = useQueryClient();
  const form = useForm<FindingFormValues>({ resolver: zodResolver(findingFormSchema), defaultValues: findingFormValues(f, asset) });
  const initialCves = findingCveIds(f);
  const [cveIds, setCveIds] = useState(initialCves);
  const fields = useFindingFields({ f, asset, projectStatus, form, cveIds, onCveIds: setCveIds });
  const { kind, network, application, detailed } = fields;
  // Foto diantre dan ditandai hapus di form; baru berlaku saat Save, sesudah isian temuan tersimpan.
  const [queued, setQueued] = useState<File[]>([]);
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  // Sesudah isian tersimpan, mengulang Save (Retry upload) hanya melanjutkan foto, tidak menyimpan temuan lagi.
  const [fieldsSaved, setFieldsSaved] = useState(false);
  const save = useMutation({
    mutationFn: async (v: FindingFormValues) => {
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
  async function saveFields(v: FindingFormValues) {
    await updateFinding(f.vulna_id, {
      ...(network ? networkFindingInput(v) : application ? applicationFindingInput(v, kind) : {}),
      ...(detailed ? {
        status: v.status !== f.status ? v.status : undefined,
        status_note: v.status === "closed_with_note" && (v.status_note !== (f.status_note ?? "") || v.status !== f.status) ? v.status_note : undefined,
      } : {}),
      catalog_vulna_id: v.catalog_vulna_id && Number(v.catalog_vulna_id) !== f.catalog_vulna_id ? Number(v.catalog_vulna_id) : undefined,
      finding_code: fields.canEditCode ? v.finding_code || undefined : undefined,
      custom_title: v.custom_title,
      severity: v.severity,
      // Hanya bila CVSS berubah, dan selalu keadaan lengkap: menyimpan temuan lama tidak menulis ulang CVSS-nya.
      ...toFindingCvssUpdate(v, cvssFormValuesOf(f)),
      endpoint: v.endpoint,
      owasp_category: fields.owasp && v.owasp_category !== (f.owasp_category ?? "") ? v.owasp_category : undefined,
      cve_ids: cveIds.join() !== initialCves.join() ? cveIds : undefined,
    });
  }
  const locked = save.isPending || fieldsSaved;
  return (
    <form noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex w-full flex-col gap-3">
      {save.error ? <Alert tone="error" title="Could not save changes" compact>{save.error.message}</Alert> : null}
      {fieldsSaved && save.error ? <Alert tone="info" title="The finding is already saved" compact>Photos that failed are still here. Click Retry upload to continue without saving the finding again.</Alert> : null}
      {fields.catalogError ? <Alert tone="error" title="Could not load the catalog" compact>{fields.catalogError.message}</Alert> : null}
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3">
      {fields.identity}
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        {fields.code}
        {fields.title}
      </div>
      {fields.severity}
      {fields.cvss}
      {detailed ? <>
        {fields.status}
        <RichTextSection toolbarClassName="-top-0.5">
          {fields.texts({ cwe: fields.cwe, owasp: fields.owasp, afterDescription: <>{fields.cve}{fields.sources}</>, disabled: locked })}
        </RichTextSection>
      </> : <>
        {fields.endpoint}
        {fields.cve}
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
