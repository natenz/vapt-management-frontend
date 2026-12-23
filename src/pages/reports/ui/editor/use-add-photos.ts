import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { checkEvidenceFiles, MAX_EVIDENCE_PHOTOS, uploadEvidence } from "@/entities/finding";

type Options = {
  findingId: number;
  /** Foto yang sudah ada. */
  count: number;
  enabled: boolean;
  /** Isian temuannya sedang tampil; tempelan di tempat lain bukan untuk temuan ini. */
  visible: boolean;
  /** Dipanggil sebelum mengunggah, supaya keterangan yang baru diketik tersimpan dulu. */
  before: () => Promise<boolean>;
  after: () => Promise<void>;
};

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** Menambah foto lewat pilih file, seret, atau tempel. Fotonya langsung tersimpan di temuan. */
export function useAddPhotos({ findingId, count, enabled, visible, before, after }: Options) {
  const [problem, setProblem] = useState("");
  const [dragging, setDragging] = useState(false);
  /** Yang sudah diterima tapi belum masuk hitungan `count`. */
  const waiting = useRef(0);
  const upload = useMutation({
    // Screenshot sering ditempel beruntun; yang berikutnya menunggu giliran.
    scope: { id: `photos ${findingId}` },
    mutationFn: async (files: File[]) => {
      try {
        await before();
        for (const file of files) await uploadEvidence(findingId, file);
      } finally {
        await after();
        waiting.current -= files.length;
      }
    },
  });

  function add(files: File[]) {
    if (!enabled || files.length === 0) return;
    const found = checkEvidenceFiles(count + waiting.current, files);
    setProblem(!found ? "" : found.code === "too_many" ? `At most ${MAX_EVIDENCE_PHOTOS} photos per finding. Remove one to add another.` : `${found.name} must be a PNG or JPEG photo of at most 5 MB.`);
    if (found) return;
    waiting.current += files.length;
    upload.mutate(files);
  }

  const latest = useRef(add);
  useEffect(() => { latest.current = add; });
  useEffect(() => {
    if (!enabled || !visible) return;
    // Di document, karena sesudah mengambil screenshot biasanya belum ada kotak yang dipencet.
    const paste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []);
      // Salinan dari Word membawa teks dan gambarnya sekaligus: yang dimaksud teksnya.
      if (files.length === 0 || event.clipboardData?.getData("text/plain")) return;
      if (event.target instanceof Element && event.target.closest("[role=dialog]")) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current(files);
    };
    document.addEventListener("paste", paste, true);
    return () => document.removeEventListener("paste", paste, true);
  }, [enabled, visible]);

  return {
    add,
    problem,
    dragging,
    pending: upload.isPending,
    error: upload.error,
    /** Dipasang di seluruh isian temuan: file yang meleset dari kotaknya tidak membuka fotonya di tab ini. */
    dropArea: enabled ? {
      onDragOver: (event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      },
      onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); },
      onDrop: (event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setDragging(false);
        add(Array.from(event.dataTransfer.files));
      },
    } : {},
  };
}
export type AddPhotos = ReturnType<typeof useAddPhotos>;
