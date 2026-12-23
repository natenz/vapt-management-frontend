import { Minus, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import type { OutlineItem } from "../model/parts";
import { openPdf, OutdatedAppError, type PdfFile, type PdfPage } from "../model/pdf";
import { findParts, type PartPlace } from "../model/places";

const MIN_SCALE = 0.3;
const MAX_SCALE = 3;
const STEP = 0.1;
/** Selebar kolom, tapi tidak membesar tanpa batas di kolom yang lebar. */
const MAX_FIT = 1.25;
/** Jarak kiri dan kanan halaman (p-4), ditambah satu piksel supaya pembulatan tidak memunculkan gulir ke samping. */
const GUTTER = 33;
/** Jarak antar halaman dan di atas halaman pertama (gap-4, p-4). */
const GAP = 16;
/** Bagian dianggap sedang dibaca kalau judulnya sudah sedekat ini dari atas. */
const READING_LINE = 90;

/** Bagian report di dalam dokumennya, untuk yang membaca seluruh report. */
export type PdfParts = {
  items: OutlineItem[];
  /** Tombol di sebelah kanan judul tiap bagian. */
  action?: (part: string) => ReactNode;
  /** Bagian yang sedang dibaca berganti karena dokumennya digulir. */
  onRead: (part: string) => void;
  /** Bagian yang dituju; objek baru berarti digulir ke sana lagi. */
  goTo?: { part: string };
};

type Props = {
  /** Kosong selama file pertamanya dibuat. */
  file?: Blob;
  /** Apa yang sedang dipreview. Kalau berganti, halaman lama dibuang dan mulai dari atas lagi. */
  target?: string;
  /** Tempat tombol zoom; tanpa ini tampil di atas halaman. */
  zoomSlot?: HTMLElement | null;
  parts?: PdfParts;
};

/**
 * Halaman PDF digambar sendiri, bukan lewat penampil bawaan browser: yang itu kembali ke halaman 1 dan berkedip tiap kali
 * filenya diganti. Di sini halaman lama tetap tampil sampai yang baru selesai digambar.
 */
export function PdfPages({ file, target = "", zoomSlot, parts }: Props) {
  const [pdf, setPdf] = useState<PdfFile>();
  const [shownTarget, setShownTarget] = useState(target);
  const [places, setPlaces] = useState<PartPlace[]>();
  const [error, setError] = useState<Error>();
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  if (shownTarget !== target) {
    setShownTarget(target);
    setPdf(undefined);
    setPlaces(undefined);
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
  const items = parts?.items;
  useEffect(() => {
    if (!pdf || !items) return;
    let active = true;
    // Tanpa letaknya dokumen tetap terbaca, hanya tidak bisa dituju dari daftar isi.
    findParts(pdf, items).catch(() => []).then((found) => { if (active) setPlaces(found); });
    return () => { active = false; };
  }, [pdf, items]);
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

  // Gulungan yang diminta dari daftar isi tidak dianggap sedang membaca bagian lain, mis. bagian di halaman terakhir.
  const sentTo = useRef<number>(undefined);
  const topOf = ({ page, top }: PartPlace) => GAP + (pdf?.pages ?? []).slice(0, page).reduce((sum, p) => sum + p.height * scale + GAP, 0) + top * scale;
  const goTo = parts?.goTo;
  const arrived = useRef<object>(undefined);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !goTo || !pdf || !places || arrived.current === goTo) return;
    arrived.current = goTo;
    const place = places.find((p) => p.part === goTo.part);
    if (!place) return;
    el.scrollTop = Math.max(0, topOf(place) - GAP);
    sentTo.current = el.scrollTop;
  });
  function read() {
    const el = scroller.current;
    if (!el || !parts || !places?.length || el.scrollTop === sentTo.current) return;
    sentTo.current = undefined;
    parts.onRead((places.filter((p) => topOf(p) <= el.scrollTop + READING_LINE).at(-1) ?? places[0]!).part);
  }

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
      <div ref={scroller} role="group" aria-label="Report pages" tabIndex={0} onScroll={parts ? read : undefined} className="min-h-0 flex-1 overflow-auto bg-surface-hover p-4 [scrollbar-gutter:stable] focus-ring">
        {pdf ? (
          <div className="mx-auto flex w-max flex-col items-center gap-4">
            {pdf.pages.map((page, i) => <Page key={i} page={page} scale={scale} label={`Page ${i + 1} of ${pdf.pages.length}`}>
              {parts?.action ? places?.filter((p) => p.page === i).map((p) => (
                <div key={p.part} className="absolute right-1.5" style={{ top: Math.max(6, p.top * scale - 4) }}>{parts.action!(p.part)}</div>
              )) : null}
            </Page>)}
          </div>
        ) : error ? null : (
          <p className="flex items-center justify-center gap-3 py-24 text-body-sm text-ink-secondary"><Spinner label="Loading preview" />Preparing the preview…</p>
        )}
      </div>
    </>
  );
}

/** Kertasnya selalu putih, juga di tema gelap. Hanya halaman di sekitar yang terlihat yang digambar, supaya report panjang tidak menghabiskan memori. */
function Page({ page, scale, label, children }: { page: PdfPage; scale: number; label: string; children?: ReactNode }) {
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
      {children}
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
