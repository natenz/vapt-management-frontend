import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { loadPreview, type PreviewFile } from "../model/preview";
import { DocxPages } from "./docx-pages";
import { PdfPages } from "./pdf-pages";

export type PreviewMode = "part" | "whole";
export type DownloadKind = "docx" | "pdf";

type Props = {
  projectId: number;
  assetId?: number;
  part: string;
  mode: PreviewMode;
  onMode: (mode: PreviewMode) => void;
  /** Berganti kalau isi yang ditampilkan berubah. */
  version: string;
  onDownload: (kind: DownloadKind) => void;
  downloading: boolean;
  downloadError?: string;
};

/** Preview sederhana dirender ulang seluruhnya di browser, jadi tidak ikut tiap simpanan. */
const SIMPLE_DELAY = 4000;

export function ReportPreview({ projectId, assetId, part, mode, onMode, version, onDownload, downloading, downloadError }: Props) {
  const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
  // Konverter yang sudah gagal tidak ditunggu lagi tiap kali preview diperbarui.
  const simple = useRef(false);
  const target = JSON.stringify([projectId, assetId ?? null, mode === "part" ? part : null]);
  const [kept, setKept] = useState<{ target: string; preview: PreviewFile }>();
  const isSimple = kept?.preview.kind === "docx";
  const settled = useSettled(version, target, isSimple ? SIMPLE_DELAY : 0);

  const query = useQuery({
    queryKey: ["report-preview", target, settled],
    // Permintaan lama dibatalkan begitu ada isi yang lebih baru.
    queryFn: async ({ signal }) => {
      const preview = await loadPreview({ projectId, assetId, part: mode === "part" ? part : undefined, signal, simple: simple.current });
      simple.current = preview.kind === "docx";
      return preview;
    },
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  });
  // Hasil terakhir tetap tampil selama yang baru dibuat, juga kalau yang baru gagal.
  if (query.data && kept?.preview !== query.data) setKept({ target, preview: query.data });
  const preview = kept?.target === target ? kept.preview : undefined;

  return (
    <section aria-label="Preview" aria-busy={query.isFetching} className="relative flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
        <div role="group" aria-label="Preview of" className="flex h-8 items-center gap-0.5 rounded-md bg-surface-subtle p-1">
          {([["part", "This part"], ["whole", "Whole report"]] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => onMode(value)}
              className={cn("h-full rounded-sm px-2 text-xs whitespace-nowrap focus-ring", mode === value ? "bg-surface text-ink shadow-float" : "text-ink-muted hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
        <div ref={setZoomSlot} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="ml-auto" leadingIcon={<Download aria-hidden />} trailingIcon={<ChevronDown aria-hidden />} loading={downloading}>Download</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onDownload("docx")}>Word (.docx)</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDownload("pdf")}>PDF (.pdf)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Melayang di atas halaman, jadi muncul dan hilangnya tidak menggeser apa pun. */}
      <p role="status" className="pointer-events-none absolute right-6 bottom-3 z-10 rounded-full bg-surface text-caption text-ink-secondary shadow-float not-empty:px-3 not-empty:py-1">
        {query.isFetching && preview ? "Updating preview…" : ""}
      </p>

      {downloadError ? <Alert tone="error" title="Report download failed" compact className="m-3 mb-0">{downloadError}</Alert> : null}
      {query.error ? (
        <Alert tone="error" title="The preview could not be updated" className="m-3" action={<Button size="sm" onClick={() => void query.refetch()}>Try again</Button>}>
          {query.error.message}
        </Alert>
      ) : null}
      {preview?.kind === "docx" ? (
        <>
          <p className="border-b border-border px-4 py-2 text-body-sm text-ink-secondary">
            Simple preview: page breaks and the watermark can differ from the Word file.{" "}
            <Button type="button" variant="link" size="sm" onClick={() => { simple.current = false; void query.refetch(); }}>Try the full preview</Button>
          </p>
          <DocxPages file={preview.file} />
        </>
      ) : preview || !query.error ? (
        <PdfPages file={preview?.file} target={target} zoomSlot={zoomSlot} />
      ) : null}
    </section>
  );
}

/** Nilai yang baru dipakai sesudah tidak berubah selama `delay`; ganti `key` langsung memakai nilai terbaru. */
function useSettled(value: string, key: string, delay: number) {
  const [settled, setSettled] = useState({ value, key });
  useEffect(() => {
    const timer = setTimeout(() => setSettled({ value, key }), delay);
    return () => clearTimeout(timer);
  }, [value, key, delay]);
  return delay === 0 || settled.key !== key ? value : settled.value;
}
