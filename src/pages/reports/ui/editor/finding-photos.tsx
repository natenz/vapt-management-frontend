import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { checkEvidenceFiles, deleteEvidence, EvidencePhoto, MAX_EVIDENCE_PHOTOS, uploadEvidence, type Evidence, type Finding } from "@/entities/finding";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { orderedPhotos } from "../../model/photos";
import { MAX_CAPTION, type FindingDraft } from "../../model/sessions";
import { Section } from "./details-part";

type Props = {
  finding: Finding;
  photos: FindingDraft["photos"];
  onChange: (photos: FindingDraft["photos"]) => void;
  /** Dipanggil sebelum menambah atau menghapus, supaya keterangan yang baru diketik tersimpan dulu. */
  beforeChange: () => Promise<boolean>;
  onChanged: () => Promise<void>;
  canAdd: boolean;
  canDelete: (evidence: Evidence) => boolean;
};

/** Foto di report: urutan dan keterangannya tersimpan sendiri; tambah dan hapus berlaku saat itu juga. */
export function FindingPhotos({ finding, photos, onChange, beforeChange, onChanged, canAdd, canDelete }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [deleting, setDeleting] = useState<Evidence>();
  const shown = orderedPhotos(photos, finding);
  const legacy = (finding.evidences ?? []).filter((e) => e.s3_bucket !== "local");
  const save = (next: typeof shown) => onChange(next.map(({ evidence, caption }) => ({ evidence_id: evidence.evidence_id, caption })));

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      await beforeChange();
      try {
        for (const file of files) await uploadEvidence(finding.vulna_id, file);
      } finally {
        await onChanged();
      }
    },
  });
  const remove = useMutation({
    mutationFn: async (evidence: Evidence) => {
      await beforeChange();
      await deleteEvidence(evidence.evidence_id);
      await onChanged();
    },
    onSuccess: () => setDeleting(undefined),
  });

  function pick(files: File[]) {
    if (files.length === 0) return;
    const found = checkEvidenceFiles(shown.length, files);
    setProblem(!found ? "" : found.code === "too_many" ? `At most ${MAX_EVIDENCE_PHOTOS} photos per finding. Remove one to add another.` : `${found.name} must be a PNG or JPEG photo of at most 5 MB.`);
    if (!found) upload.mutate(files);
  }
  function move(index: number, by: 1 | -1) {
    const next = [...shown];
    next.splice(index + by, 0, ...next.splice(index, 1));
    save(next);
  }

  return (
    <Section title="Screenshots" note={shown.length > 0 ? "In the report they appear in this order. Without a caption the file name is used." : undefined}>
      {shown.length === 0 && legacy.length === 0 ? <p className="text-body-sm text-ink-muted">No screenshots.</p> : null}
      {shown.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {shown.map(({ evidence, caption }, i) => (
            <li key={evidence.evidence_id} aria-label={`Screenshot ${i + 1}`} className="flex flex-wrap items-start gap-3">
              <EvidencePhoto evidence={evidence} />
              <div className="flex min-w-48 flex-1 flex-col gap-2">
                <Field label="Caption" error={caption.length > MAX_CAPTION ? `At most ${MAX_CAPTION} characters` : undefined}>
                  {(f) => <Input {...f} autoComplete="off" placeholder={evidence.file_name} value={caption} onChange={(e) => save(shown.map((p, n) => (n === i ? { ...p, caption: e.target.value } : p)))} />}
                </Field>
                <div className="flex gap-1">
                  <Button type="button" variant="quiet" size="icon-sm" aria-label={`Move screenshot ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden /></Button>
                  <Button type="button" variant="quiet" size="icon-sm" aria-label={`Move screenshot ${i + 1} down`} disabled={i === shown.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden /></Button>
                  {canDelete(evidence) ? <Button type="button" variant="quiet" size="icon-sm" aria-label={`Delete screenshot ${i + 1}`} onClick={() => { remove.reset(); setDeleting(evidence); }}><Trash2 aria-hidden /></Button> : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {legacy.length > 0 ? <ul className="flex flex-col gap-1 text-body-sm break-all text-ink-secondary">{legacy.map((e) => <li key={e.evidence_id}>{e.file_name}</li>)}</ul> : null}

      {canAdd ? (
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Add screenshots" accept="image/png,image/jpeg" multiple onChange={(e) => { pick(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          <Button type="button" variant="outline" size="sm" leadingIcon={<Upload aria-hidden />} loading={upload.isPending} disabled={upload.isPending || shown.length >= MAX_EVIDENCE_PHOTOS} onClick={() => input.current?.click()}>Add screenshot</Button>
          <span className="text-caption text-ink-muted">{shown.length} of {MAX_EVIDENCE_PHOTOS} · PNG or JPEG, at most 5 MB</span>
        </div>
      ) : null}
      {problem ? <p role="alert" className="text-caption text-error">{problem}</p> : null}
      {upload.error ? <Alert tone="error" compact title="Could not add the screenshot">{upload.error.message}</Alert> : null}

      <Dialog open={deleting !== undefined} onOpenChange={(open) => { if (!open && !remove.isPending) setDeleting(undefined); }}>
        <DialogContent size="sm">
          <DialogHeader><DialogTitle>Delete screenshot?</DialogTitle></DialogHeader>
          <DialogDescription className="mt-3">{deleting?.file_name} will be deleted from the finding, not only from the report. This cannot be undone.</DialogDescription>
          {remove.error ? <Alert tone="error" title="Could not delete the screenshot" compact>{remove.error.message}</Alert> : null}
          <DialogFooter>
            <Button type="button" variant="quiet" disabled={remove.isPending} onClick={() => setDeleting(undefined)}>Cancel</Button>
            <Button type="button" variant="solid" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting)}>Delete screenshot</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
