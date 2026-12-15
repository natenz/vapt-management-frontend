import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Plus, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  checkEvidenceFiles,
  deleteEvidence,
  EvidencePhoto,
  MAX_EVIDENCE_PHOTOS,
  uploadEvidence,
  type Evidence,
  type Finding,
} from "@/entities/finding";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Spinner } from "@/shared/ui/spinner";
import { notify } from "@/shared/ui/toast";

const tileClass =
  "flex min-h-33 w-36 flex-col items-center justify-center gap-1 rounded-sm border border-dashed border-border-control bg-surface-subtle p-2 text-center text-body-sm text-ink";

type EvidenceManagerProps = {
  finding: Finding;
  /** Hak tambah foto (create Findings) yang sudah digabung dengan tahap proyek. */
  canAdd: boolean;
  /** Foto mana yang boleh dihapus: hak delete, dan pencatat assigned hanya foto yang ia unggah. */
  canDelete: (evidence: Evidence) => boolean;
};

/**
 * Isi tab Evidence temuan yang sudah disimpan: foto bisa ditambah (langsung terunggah, tanpa tombol Save) dan
 * dihapus lewat konfirmasi. Tombolnya hanya muncul bagi yang diizinkan server, yang tetap memeriksa ulang.
 */
export function EvidenceManager({ finding, canAdd, canDelete }: EvidenceManagerProps) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState("");
  const [dragging, setDragging] = useState(false);
  // Foto yang akan dihapus disimpan terpisah dari status buka popup, supaya isinya tidak hilang saat popup menutup.
  const [removing, setRemoving] = useState<Evidence | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);

  const evidences = finding.evidences ?? [];
  const photos = evidences.filter((e) => e.s3_bucket === "local");
  const files = evidences.filter((e) => e.s3_bucket !== "local");
  const deletable = photos.filter(canDelete);
  const atLimit = photos.length >= MAX_EVIDENCE_PHOTOS;
  const refresh = () => qc.invalidateQueries({ queryKey: ["findings", finding.project_id] });

  const upload = useMutation({
    mutationFn: async (selected: File[]) => {
      for (const file of selected) {
        setUploading(file.name);
        await uploadEvidence(finding.vulna_id, file);
        // Ditunggu supaya foto sudah ada di daftar saat penanda unggah hilang.
        await refresh();
      }
    },
    onError: (e) => setError(e.message),
    onSettled: () => setUploading(""),
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteEvidence(id),
    onSuccess: async () => {
      setRemoveOpen(false);
      await refresh();
      notify.success("Photo deleted");
    },
  });

  function pick(selected: File[]) {
    if (!canAdd || upload.isPending || selected.length === 0) return;
    const problem = checkEvidenceFiles(photos.length, selected);
    if (problem) {
      setError(problem.code === "too_many" ? "At most 5 photos per finding. Remove one to add another." : `${problem.name} must be a PNG or JPEG photo of at most 5 MB.`);
      return;
    }
    setError("");
    upload.mutate(selected);
  }
  const choose = () => input.current?.click();
  const askRemove = (e: Evidence) => {
    remove.reset();
    setRemoving(e);
    setRemoveOpen(true);
  };

  const showDropzone = canAdd && photos.length === 0 && !upload.isPending;
  const showTile = canAdd && !atLimit && !upload.isPending;

  return (
    <div
      className={cn("flex flex-col gap-3 rounded-sm", dragging && canAdd && "ring-2 ring-brand/40")}
      onDragEnter={(event) => { if (!canAdd) return; event.preventDefault(); dragDepth.current += 1; setDragging(true); }}
      onDragOver={(event) => { if (!canAdd) return; event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }}
      onDragLeave={(event) => { if (!canAdd) return; event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragging(false); }}
      onDrop={(event) => { if (!canAdd) return; event.preventDefault(); dragDepth.current = 0; setDragging(false); pick(Array.from(event.dataTransfer.files)); }}
    >
      <h3 className="text-title-sm text-ink">
        Evidence <span className="ml-1 text-body-sm font-normal text-ink-muted">{photos.length} of {MAX_EVIDENCE_PHOTOS} photos</span>
      </h3>

      {canAdd ? (
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label="Add evidence photos"
          accept="image/png,image/jpeg"
          multiple
          disabled={upload.isPending}
          onChange={(event) => { pick(Array.from(event.target.files ?? [])); event.target.value = ""; }}
        />
      ) : null}

      {evidences.length === 0 && !canAdd ? <p className="text-body-sm text-ink-muted">No evidence uploaded.</p> : null}

      {showDropzone ? (
        <div role="group" aria-label="Upload evidence photos" className="flex flex-col items-center gap-3 rounded-sm border border-dashed border-border-control bg-surface-subtle p-5 text-center sm:flex-row sm:gap-4 sm:text-left">
          <ImagePlus className="size-6 shrink-0 text-ink-secondary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-button text-ink">{dragging ? "Drop the photos here" : "Drag photos here"}</p>
            <p className="mt-1 text-caption text-ink-muted">PNG or JPEG · Max. 5 MB per photo</p>
          </div>
          <Button type="button" variant="outline" leadingIcon={<Upload />} onClick={choose}>Choose photo</Button>
        </div>
      ) : null}

      {photos.length > 0 || upload.isPending ? (
        <div role="group" aria-label={`Evidence ${finding.custom_title}`} className="flex flex-wrap gap-2.5">
          {photos.map((e) => (
            <div key={e.evidence_id} className="relative">
              <EvidencePhoto evidence={e} />
              {canDelete(e) ? (
                <Button type="button" variant="outline" size="icon-sm" className="absolute right-1 top-1 rounded-full bg-surface" aria-label={`Remove photo ${e.file_name}`} onClick={() => askRemove(e)}>
                  <X aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          {upload.isPending ? (
            <div className={cn(tileClass, "border-solid")}>
              <Spinner label="Uploading" className="size-5" />
              <span>Uploading…</span>
              <span className="max-w-full truncate text-caption text-ink-muted">{uploading}</span>
            </div>
          ) : null}
          {showTile ? (
            <button type="button" className={cn(tileClass, "cursor-pointer hover:border-brand hover:bg-brand-tint/30 focus-ring")} onClick={choose}>
              <Plus className="size-5 text-brand" aria-hidden />
              Add photo
              <span className="text-caption text-ink-muted" aria-hidden>PNG or JPEG · 5 MB</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? <p role="alert" className="text-caption text-error">{error}</p> : null}

      {canAdd && atLimit ? <p className="rounded-sm border border-border bg-surface-subtle px-3 py-1.5 text-caption text-ink-muted">5 of 5 photos. Remove one to add another.</p> : null}
      {canAdd && deletable.length > 0 && deletable.length < photos.length ? (
        <p className="rounded-sm border border-border bg-surface-subtle px-3 py-1.5 text-caption text-ink-muted">You can add photos to this finding, but only remove photos you uploaded yourself.</p>
      ) : null}
      {!canAdd && photos.length > 0 && deletable.length === 0 ? (
        <p className="rounded-sm border border-border bg-surface-subtle px-3 py-1.5 text-caption text-ink-muted">View only. Photos are added by the pentester on the finding.</p>
      ) : null}

      {files.length > 0 ? (
        <ul className="flex flex-col gap-1 break-all text-body-sm text-ink-secondary">
          {files.map((e) => (
            <li key={e.evidence_id}>{e.file_name}</li>
          ))}
        </ul>
      ) : null}

      <Dialog open={removeOpen} onOpenChange={(open) => !remove.isPending && setRemoveOpen(open)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete this photo?</DialogTitle>
          </DialogHeader>
          {removing ? <p className="mt-3 break-all rounded-sm border border-border px-3 py-2 text-body-sm text-ink">{removing.file_name}</p> : null}
          <DialogDescription className="mt-3">The photo is removed from the finding and from the Word report. This cannot be undone.</DialogDescription>
          {remove.error ? <Alert tone="error" title="Could not delete the photo" compact>{remove.error.message}</Alert> : null}
          <DialogFooter>
            <Button type="button" variant="quiet" disabled={remove.isPending} onClick={() => setRemoveOpen(false)}>Cancel</Button>
            <Button type="button" variant="solid" loading={remove.isPending} onClick={() => removing && remove.mutate(removing.evidence_id)}>Delete photo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
