import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { deleteEvidence, EvidencePhoto, MAX_EVIDENCE_PHOTOS, type Evidence, type Finding } from "@/entities/finding";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { orderedPhotos } from "../../model/photos";
import { MAX_CAPTION, type FindingDraft } from "../../model/sessions";
import { Section } from "./details-part";
import type { AddPhotos } from "./use-add-photos";

type Props = {
  finding: Finding;
  photos: FindingDraft["photos"];
  onChange: (photos: FindingDraft["photos"]) => void;
  adding: AddPhotos;
  /** Dipanggil sebelum menghapus, supaya keterangan yang baru diketik tersimpan dulu. */
  beforeChange: () => Promise<boolean>;
  onChanged: () => Promise<void>;
};

const legacyOf = (finding: Finding) => (finding.evidences ?? []).filter((e) => e.s3_bucket !== "local");

/** Foto di report: urutan dan keterangannya tersimpan sendiri; tambah dan hapus berlaku saat itu juga. */
export function FindingPhotos({ finding, photos, onChange, adding, beforeChange, onChanged }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState<Evidence>();
  const shown = orderedPhotos(photos, finding);
  const legacy = legacyOf(finding);
  const save = (next: typeof shown) => onChange(next.map(({ evidence, caption }) => ({ evidence_id: evidence.evidence_id, caption })));

  const remove = useMutation({
    mutationFn: async (evidence: Evidence) => {
      await beforeChange();
      await deleteEvidence(evidence.evidence_id);
      await onChanged();
    },
    onSuccess: () => setDeleting(undefined),
  });

  function move(index: number, by: 1 | -1) {
    const next = [...shown];
    next.splice(index + by, 0, ...next.splice(index, 1));
    save(next);
  }

  return (
    <Section title="Screenshots" note={shown.length > 0 ? "In the report they appear in this order. Without a caption the file name is used." : undefined}>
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
                  <Button type="button" variant="quiet" size="icon-sm" aria-label={`Delete screenshot ${i + 1}`} onClick={() => { remove.reset(); setDeleting(evidence); }}><Trash2 aria-hidden /></Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <LegacyFiles files={legacy} />

      {shown.length < MAX_EVIDENCE_PHOTOS ? (
        <div
          role="group"
          aria-label="Add screenshots"
          className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-dashed border-border-control bg-surface-subtle p-4 transition-colors duration-150", adding.dragging && "border-brand bg-brand-soft")}
        >
          <ImagePlus className="size-5 shrink-0 text-ink-secondary" aria-hidden />
          <div className="min-w-40 flex-1">
            <p className="text-button text-ink">{adding.dragging ? "Drop the screenshots here" : "Drag or paste screenshots here"}</p>
            <p className="text-caption text-ink-muted">{shown.length} of {MAX_EVIDENCE_PHOTOS} · PNG or JPEG, at most 5 MB</p>
          </div>
          <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Screenshot files" accept="image/png,image/jpeg" multiple onChange={(e) => { adding.add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          <Button type="button" variant="outline" size="sm" loading={adding.pending} disabled={adding.pending} onClick={() => input.current?.click()}>Choose files</Button>
        </div>
      ) : <p className="text-caption text-ink-muted">{MAX_EVIDENCE_PHOTOS} of {MAX_EVIDENCE_PHOTOS} screenshots. Delete one to add another.</p>}
      {adding.problem ? <p role="alert" className="text-caption text-error">{adding.problem}</p> : null}
      {adding.error ? <Alert tone="error" compact title="Could not add the screenshot">{adding.error.message}</Alert> : null}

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

/** Foto yang hanya dilihat, untuk pentester. */
export function FindingPhotosView({ finding }: { finding: Finding }) {
  const shown = orderedPhotos([], finding);
  const legacy = legacyOf(finding);
  return (
    <Section title="Screenshots">
      {shown.length === 0 && legacy.length === 0 ? <p className="text-body-sm text-ink-muted">No screenshots.</p> : null}
      {shown.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {shown.map(({ evidence, caption }, i) => (
            <li key={evidence.evidence_id} aria-label={`Screenshot ${i + 1}`} className="flex flex-wrap items-center gap-3 text-body-sm">
              <EvidencePhoto evidence={evidence} />
              <p className={cn("min-w-40 flex-1 wrap-anywhere", caption ? "text-ink" : "text-ink-muted")}>{caption || "No caption"}</p>
            </li>
          ))}
        </ol>
      ) : null}
      <LegacyFiles files={legacy} />
      <p className="text-caption text-ink-muted">Here only the Technical Writer adds and removes screenshots. Add yours in the Findings tab.</p>
    </Section>
  );
}

/** Berkas dari sebelum foto disimpan di server ini: namanya saja. */
function LegacyFiles({ files }: { files: Evidence[] }) {
  if (files.length === 0) return null;
  return <ul className="flex flex-col gap-1 text-body-sm break-all text-ink-secondary">{files.map((e) => <li key={e.evidence_id}>{e.file_name}</li>)}</ul>;
}
