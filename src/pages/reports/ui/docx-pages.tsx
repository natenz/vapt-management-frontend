import { useEffect, useRef, useState } from "react";
import { Alert } from "@/shared/ui/alert";
import { ReloadNotice } from "./pdf-pages";

/** Lebar satu lembar A4 berikut jarak di kiri dan kanannya, dalam piksel CSS. */
const SHEET = 854;

/** Cadangan tanpa konverter PDF: dokumen Word dirender di browser. Pemenggalan halamannya bisa beda dari Word. */
export function DocxPages({ file }: { file: Blob }) {
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState<string>();
  const [outdated, setOutdated] = useState(false);
  const [scale, setScale] = useState(1);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth) setScale(Math.min(1, el.clientWidth / SHEET)); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    async function render() {
      // Nama file ini berganti tiap deploy: tab yang terbuka sejak sebelum deploy tidak bisa mengambilnya lagi.
      const library = await import("docx-preview").catch(() => undefined);
      if (!library) {
        if (active) setOutdated(true);
        return;
      }
      try {
        const container = document.createElement("div");
        await library.renderAsync(file, container, undefined, {
          renderAltChunks: false,
          useBase64URL: true,
          ignoreLastRenderedPageBreak: false,
        });
        // Tautan menuju bagian lain di dokumen tetap bisa digunakan.
        for (const link of container.querySelectorAll("a[href]")) {
          if (!link.getAttribute("href")?.startsWith("#")) link.removeAttribute("href");
        }
        // Sisa pemenggalan halaman di template: di Word lembar ini tidak ada.
        for (const page of container.querySelectorAll("section.docx")) {
          const body = page.querySelector("article");
          if (body && !body.textContent?.trim() && !body.querySelector("img, svg")) page.remove();
        }
        if (!active) return;
        setError(undefined);
        setHtml(`<!doctype html><html lang="id"><head><meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'">
          <style>body { margin: 0; }</style></head><body>${container.innerHTML}</body></html>`);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "The report preview could not be loaded.");
      }
    }
    void render();
    return () => { active = false; };
  }, [file]);

  if (outdated) return <ReloadNotice />;
  if (error) return <Alert tone="error" title="The preview could not be shown" className="m-4">{error}</Alert>;
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-hidden">
      {html ? (
        <iframe
          title="Report preview"
          sandbox=""
          srcDoc={html}
          className="origin-top-left bg-ink-inverse"
          // Diperkecil dari luar: isinya dikurung (tanpa skrip), jadi tidak bisa mengukur sendiri.
          style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})` }}
        />
      ) : <p role="status" className="p-6 text-body-sm text-ink-muted">Preparing the preview…</p>}
    </div>
  );
}
