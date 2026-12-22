import { ExternalLink, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Spinner } from "@/shared/ui/spinner";

/** PDF = halaman yang sama dengan file Word. DOCX = cadangan saat server tidak bisa membuat PDF. */
export type PreviewFile = { kind: "pdf" | "docx"; file: Blob };

type Props = { pending: boolean; error?: string; preview?: PreviewFile; title: string };

const FRAME = "h-[80dvh] w-full bg-surface";

export function ReportPreview({ pending, error, preview, title }: Props) {
  return (
    <section
      aria-label="Preview"
      aria-busy={pending}
      className="min-w-0 overflow-hidden rounded-md border border-border bg-surface-subtle lg:sticky lg:top-0"
    >
      {pending ? (
        <div className="flex min-h-96 items-center justify-center gap-3 px-6 text-body-sm text-ink-secondary">
          <Spinner label="Loading preview" />
          Preparing the preview…
        </div>
      ) : error ? (
        <Alert tone="error" title="Report preview failed" className="m-4">{error}</Alert>
      ) : preview?.kind === "pdf" ? (
        <PdfPreview file={preview.file} title={title} />
      ) : preview ? (
        <DocxPreview file={preview.file} title={title} />
      ) : (
        <EmptyState
          icon={<FileText />}
          title="No preview yet"
          description="Fill in the form, then choose Preview report."
          className="min-h-96 justify-center"
        />
      )}
    </section>
  );
}

function PdfPreview({ file, title }: { file: Blob; title: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (!url) return null;

  // Kebanyakan browser HP tidak bisa menampilkan PDF di dalam halaman.
  if (navigator.pdfViewerEnabled === false) {
    return (
      <EmptyState
        icon={<FileText />}
        title={title}
        description="This browser cannot show the PDF inside the page."
        action={<Button asChild variant="solid"><a href={url} target="_blank" rel="noreferrer">Open PDF</a></Button>}
        className="min-h-96 justify-center"
      />
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border bg-surface px-4 py-2">
        <p className="min-w-0 text-title-sm wrap-break-word text-ink">{title}</p>
        <Button asChild variant="quiet" size="sm">
          <a href={url} target="_blank" rel="noreferrer"><ExternalLink aria-hidden />Open in new tab</a>
        </Button>
      </div>
      {/* Panel thumbnail bawaan penampil PDF ditutup supaya halamannya selebar mungkin. */}
      <iframe title="Report preview" src={`${url}#navpanes=0&view=FitH`} className={FRAME} />
    </>
  );
}

/** Dokumen Word dirender di browser. Pemenggalan halamannya bisa beda dari Word. */
function DocxPreview({ file, title }: { file: Blob; title: string }) {
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState<string>();
  const [outdated, setOutdated] = useState(false);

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
        if (!active) return;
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

  if (outdated) {
    return (
      <Alert
        tone="warning"
        title="Reload the page to see the preview"
        className="m-4"
        action={<Button size="sm" onClick={() => window.location.reload()}>Reload page</Button>}
      >
        The app may have been updated while this page was open. The form is already saved.
      </Alert>
    );
  }
  if (error) return <Alert tone="error" title="Report preview failed" className="m-4">{error}</Alert>;
  return (
    <>
      <div className="flex flex-col gap-1 border-b border-border bg-surface px-4 py-2">
        <p className="text-title-sm wrap-break-word text-ink">{title}</p>
        <p className="text-body-sm text-ink-secondary">
          Simple preview: page breaks and the watermark can differ from the Word file.
        </p>
      </div>
      {html ? <iframe title="Report preview" sandbox="" srcDoc={html} className={FRAME} /> : <p role="status" className="p-6 text-body-sm text-ink-muted">Preparing the preview…</p>}
    </>
  );
}
