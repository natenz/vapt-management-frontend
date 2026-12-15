import { ImagePlus, Plus, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { checkEvidenceFiles, EvidencePhoto, MAX_EVIDENCE_PHOTOS, type Evidence } from "@/entities/finding";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

const tileClass =
  "flex min-h-33 w-36 flex-col items-center justify-center gap-1 rounded-sm border border-dashed border-border-control bg-surface-subtle p-2 text-center text-body-sm text-ink";
const noteClass = "rounded-sm border border-border bg-surface-subtle px-3 py-1.5 text-caption text-ink-muted";

function fileSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toLocaleString("en-GB", { maximumFractionDigits: 1 })} MB`;
}

type EvidenceEditorProps = {
  /** Semua berkas evidence temuan; hanya foto lokal yang bisa diubah, sisanya (berkas lama) cuma dicantumkan. */
  evidences: Evidence[];
  /** Foto tersimpan yang ditandai untuk dihapus saat Save. */
  removedIds: number[];
  /** Foto baru yang menunggu Save. */
  queued: File[];
  /** Hak tambah foto (create Findings) yang sudah digabung dengan tahap proyek. */
  canAdd: boolean;
  /** Foto mana yang boleh dihapus: hak delete, dan pencatat assigned hanya foto yang ia unggah. */
  canDelete: (evidence: Evidence) => boolean;
  /** Terkunci selama temuan disimpan. */
  disabled?: boolean;
  onQueue: (files: File[]) => void;
  onUnqueue: (index: number) => void;
  onRemove: (id: number) => void;
  onUndo: (id: number) => void;
};

/**
 * Bagian foto di form Edit temuan. Tidak menyimpan apa pun sendiri: foto baru diantre dan foto lama ditandai
 * hapus, lalu form yang mengunggah dan menghapusnya saat Save. Cancel membuang semuanya.
 */
export function EvidenceEditor({ evidences, removedIds, queued, canAdd, canDelete, disabled = false, onQueue, onUnqueue, onRemove, onUndo }: EvidenceEditorProps) {
  const input = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [previews, setPreviews] = useState<{ file: File; url: string }[]>([]);

  useEffect(() => {
    const next = queued.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [queued]);

  const photos = evidences.filter((e) => e.s3_bucket === "local");
  const legacy = evidences.filter((e) => e.s3_bucket !== "local");
  const kept = photos.filter((e) => !removedIds.includes(e.evidence_id));
  const total = kept.length + queued.length;
  const deletable = photos.filter(canDelete);
  const editable = canAdd || deletable.length > 0;
  const showDropzone = canAdd && photos.length === 0 && total < MAX_EVIDENCE_PHOTOS;
  const showTile = canAdd && photos.length > 0 && total < MAX_EVIDENCE_PHOTOS;

  function pick(selected: File[]) {
    if (!canAdd || disabled || selected.length === 0) return;
    const problem = checkEvidenceFiles(total, selected);
    if (problem) {
      setError(problem.code === "too_many" ? "At most 5 photos per finding. Remove one to add another." : `${problem.name} must be a PNG or JPEG photo of at most 5 MB.`);
      return;
    }
    setError("");
    onQueue(selected);
  }
  const choose = () => input.current?.click();

  return (
    <div
      className={cn("flex flex-col gap-3 rounded-sm", dragging && canAdd && "ring-2 ring-brand/40")}
      onDragEnter={(event) => { if (!canAdd || disabled) return; event.preventDefault(); dragDepth.current += 1; setDragging(true); }}
      onDragOver={(event) => { if (!canAdd || disabled) return; event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }}
      onDragLeave={(event) => { if (!canAdd || disabled) return; event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragging(false); }}
      onDrop={(event) => { if (!canAdd || disabled) return; event.preventDefault(); dragDepth.current = 0; setDragging(false); pick(Array.from(event.dataTransfer.files)); }}
    >
      <div className="flex flex-col gap-0.5 border-t border-border pt-4">
        <h3 className="text-title-sm text-ink">
          Screenshot / Evidence <span className="ml-1 text-body-sm font-normal text-ink-muted">{total} of {MAX_EVIDENCE_PHOTOS} photos</span>
        </h3>
        {editable ? <p className="text-caption text-ink-muted">Photos are saved when you click Save. Cancel discards your changes.</p> : null}
      </div>

      {canAdd ? (
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label="Add evidence photos"
          accept="image/png,image/jpeg"
          multiple
          disabled={disabled}
          onChange={(event) => { pick(Array.from(event.target.files ?? [])); event.target.value = ""; }}
        />
      ) : null}

      {photos.length === 0 && legacy.length === 0 && !canAdd ? <p className="text-body-sm text-ink-muted">No evidence uploaded.</p> : null}

      {showDropzone ? (
        <div role="group" aria-label="Upload evidence photos" aria-disabled={disabled || undefined} className={cn("flex flex-col items-center gap-3 rounded-sm border border-dashed border-border-control bg-surface-subtle p-5 text-center sm:flex-row sm:gap-4 sm:text-left", disabled && "opacity-60")}>
          <ImagePlus className="size-6 shrink-0 text-ink-secondary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-button text-ink">{dragging ? "Drop the photos here" : "Drag photos here"}</p>
            <p className="mt-1 text-caption text-ink-muted">PNG or JPEG · Max. 5 MB per photo</p>
          </div>
          <Button type="button" variant="outline" leadingIcon={<Upload />} disabled={disabled} onClick={choose}>Choose photo</Button>
        </div>
      ) : null}

      {photos.length > 0 || showTile ? (
        <div role="group" aria-label="Saved evidence photos" className="flex flex-wrap gap-2.5">
          {photos.map((e) => {
            const gone = removedIds.includes(e.evidence_id);
            return (
              <div key={e.evidence_id} className="relative">
                <div className={cn(gone && "opacity-55 [&_img]:grayscale")}>
                  <EvidencePhoto evidence={e} />
                </div>
                {gone ? (
                  <div className="mt-1 flex items-center justify-between gap-2 text-caption">
                    <span className="text-error">Removed on Save</span>
                    <Button type="button" variant="link" disabled={disabled} onClick={() => onUndo(e.evidence_id)}>Undo</Button>
                  </div>
                ) : canDelete(e) ? (
                  <Button type="button" variant="outline" size="icon-sm" className="absolute right-1 top-1 rounded-full bg-surface" aria-label={`Remove photo ${e.file_name}`} disabled={disabled} onClick={() => onRemove(e.evidence_id)}>
                    <X aria-hidden />
                  </Button>
                ) : null}
              </div>
            );
          })}
          {showTile ? (
            <button type="button" disabled={disabled} className={cn(tileClass, "cursor-pointer hover:border-brand hover:bg-brand-tint/30 focus-ring disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border-control disabled:hover:bg-surface-subtle")} onClick={choose}>
              <Plus className="size-5 text-brand" aria-hidden />
              Add photo
              <span className="text-caption text-ink-muted" aria-hidden>PNG or JPEG · 5 MB</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {previews.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border" aria-label="Photos to be uploaded">
          {previews.map(({ file, url }, index) => (
            <li key={`${file.name}-${index}`} className="flex min-w-0 items-center gap-3 py-2.5">
              <img src={url} alt={`Preview ${file.name}`} className="size-11 shrink-0 rounded-xs border border-border bg-surface-subtle object-contain" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-sm text-ink" title={file.name}>{file.name}</p>
                <p className="text-caption text-ink-muted tabular-nums">{fileSize(file.size)} · uploaded when you click Save</p>
              </div>
              <span className="rounded-xs bg-success-bg px-1.5 py-0.5 text-caption text-success">New</span>
              <Button type="button" variant="quiet" size="icon" disabled={disabled} aria-label={`Remove photo ${file.name}`} onClick={() => { setError(""); onUnqueue(index); }}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? <p role="alert" className="text-caption text-error">{error}</p> : null}

      {canAdd && total >= MAX_EVIDENCE_PHOTOS ? <p className={noteClass}>5 of 5 photos. Remove one to add another.</p> : null}
      {canAdd && deletable.length < photos.length && total < MAX_EVIDENCE_PHOTOS ? <p className={noteClass}>You can only remove photos you uploaded yourself.</p> : null}
      {!canAdd && deletable.length > 0 ? <p className={noteClass}>You can remove photos, but only the pentester can add them.</p> : null}
      {!canAdd && photos.length > 0 && deletable.length === 0 ? <p className={noteClass}>View only. Photos are added and removed by the pentester.</p> : null}

      {legacy.length > 0 ? (
        <ul className="flex flex-col gap-1 break-all text-body-sm text-ink-secondary">
          {legacy.map((e) => (
            <li key={e.evidence_id}>{e.file_name}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
