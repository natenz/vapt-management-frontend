import { Minus, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import { openPdf, OutdatedAppError, type PdfFile, type PdfPage } from "../model/pdf";

const MIN_SCALE = 0.3;
const MAX_SCALE = 3;
const STEP = 0.1;
/** Selebar kolom, tapi tidak membesar tanpa batas di kolom yang lebar. */
const MAX_FIT = 1.25;
/** Jarak kiri dan kanan halaman (p-4), ditambah satu piksel supaya pembulatan tidak memunculkan gulir ke samping. */
const GUTTER = 33;

type Props = {
  /** Kosong selama file pertamanya dibuat. */
  file?: Blob;
  /** Apa yang sedang dipreview. Kalau berganti, halaman lama dibuang dan mulai dari atas lagi. */
  target?: string;
  /** Tempat tombol zoom; tanpa ini tampil di atas halaman. */
  zoomSlot?: HTMLElement | null;
};

/**
 * Halaman PDF digambar sendiri, bukan lewat penampil bawaan browser: yang itu kembali ke halaman 1 dan berkedip tiap kali
 * filenya diganti. Di sini halaman lama tetap tampil sampai yang baru selesai digambar.
 */
export function PdfPages({ file, target = "", zoomSlot }: Props) {
  const [pdf, setPdf] = useState<PdfFile>();
  const [shownTarget, setShownTarget] = useState(target);
  const [error, setError] = useState<Error>();
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  if (shownTarget !== target) {
    setShownTarget(target);
    setPdf(undefined);
    setError(undefined);
  }

  useEffect(() => {
    if (!file) return;
    let active = true;
    openPdf(file).then(
      (next) => {
        if (!active) return next.close();
        setError(undefined);
        setPdf(next);
      },
      (cause: unknown) => { if (active) setError(cause instanceof Error ? cause : new Error("The PDF could not be opened.")); },
    );
    return () => { active = false; };
  }, [file]);
  useEffect(() => () => pdf?.close(), [pdf]);
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [target]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const widest = Math.max(1, ...(pdf?.pages ?? []).map((p) => p.width));
  const fit = width > GUTTER ? Math.min(MAX_FIT, (width - GUTTER) / widest) : 1;
  const scale = zoom === "fit" ? fit : zoom;
  // Ganti ukuran tidak memindahkan bagian yang sedang dibaca.
  const lastScale = useRef(scale);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop *= scale / lastScale.current;
    lastScale.current = scale;
  }, [scale]);

  const step = (by: number) => setZoom(Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round((scale + by) * 10) / 10)));
  const controls = (
    <div role="group" aria-label="Zoom" className="flex items-center gap-0.5">
      <Button type="button" variant="quiet" size="icon-sm" aria-label="Zoom out" disabled={scale <= MIN_SCALE} onClick={() => step(-STEP)}><Minus aria-hidden /></Button>
      <span className="w-10 text-center text-caption text-ink-secondary tabular-nums">{Math.round(scale * 100)}%</span>
      <Button type="button" variant="quiet" size="icon-sm" aria-label="Zoom in" disabled={scale >= MAX_SCALE} onClick={() => step(STEP)}><Plus aria-hidden /></Button>
      <Button type="button" variant="quiet" size="sm" aria-pressed={zoom === "fit"} className="aria-pressed:bg-surface-hover" onClick={() => setZoom("fit")}>Fit width</Button>
    </div>
  );

  return (
    <>
      {zoomSlot ? createPortal(controls, zoomSlot) : controls}
      {error instanceof OutdatedAppError ? <ReloadNotice /> : error ? <Alert tone="error" title="The preview could not be shown" className="m-4">{error.message}</Alert> : null}
      <div ref={scroller} role="group" aria-label="Report pages" tabIndex={0} className="min-h-0 flex-1 overflow-auto bg-surface-hover p-4 [scrollbar-gutter:stable] focus-ring">
        {pdf ? (
          <div className="mx-auto flex w-max flex-col items-center gap-4">
            {pdf.pages.map((page, i) => <Page key={i} page={page} scale={scale} label={`Page ${i + 1} of ${pdf.pages.length}`} />)}
          </div>
        ) : error ? null : (
          <p className="flex items-center justify-center gap-3 py-24 text-body-sm text-ink-secondary"><Spinner label="Loading preview" />Preparing the preview…</p>
        )}
      </div>
    </>
  );
}

/** Kertasnya selalu putih, juga di tema gelap. Hanya halaman di sekitar yang terlihat yang digambar, supaya report panjang tidak menghabiskan memori. */
function Page({ page, scale, label }: { page: PdfPage; scale: number; label: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setNear(Boolean(entry?.isIntersecting)), { root: el.closest("[role=group]"), rootMargin: "100% 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    if (!near) return el.replaceChildren();
    const controller = new AbortController();
    const canvas = document.createElement("canvas");
    canvas.className = "block size-full";
    page.render(canvas, scale * Math.min(window.devicePixelRatio || 1, 2), controller.signal).then(
      () => {
        if (controller.signal.aborted) return;
        setFailed(false);
        el.replaceChildren(canvas);
      },
      () => { if (!controller.signal.aborted) setFailed(true); },
    );
    return () => controller.abort();
  }, [page, scale, near]);

  return (
    <div className="relative">
      <div ref={holder} role="img" aria-label={label} className="bg-ink-inverse shadow-raised" style={{ width: page.width * scale, height: page.height * scale }} />
      {failed ? <p role="alert" className="absolute inset-x-4 top-4 text-body-sm text-error">This page could not be drawn.</p> : null}
    </div>
  );
}

/** Tab yang terbuka sejak sebelum deploy tidak bisa mengambil kode preview lagi. */
export function ReloadNotice() {
  return (
    <Alert
      tone="warning"
      title="Reload the page to see the preview"
      className="m-4"
      action={<Button size="sm" onClick={() => window.location.reload()}>Reload page</Button>}
    >
      The app may have been updated while this page was open. What you see as saved is safe.
    </Alert>
  );
}
