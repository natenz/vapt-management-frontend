/** Satu halaman PDF; ukurannya dalam piksel CSS pada 100%. */
export type PdfPage = {
  width: number;
  height: number;
  /** Menggambar halaman ke kanvas (ukuran kanvasnya diatur di sini). Berhenti kalau `signal` dibatalkan. */
  render: (canvas: HTMLCanvasElement, scale: number, signal: AbortSignal) => Promise<void>;
};
export type PdfFile = { pages: PdfPage[]; close: () => void };

/** Kode aplikasi yang diminta sudah tidak ada di server: nama filenya berganti tiap deploy. */
export class OutdatedAppError extends Error {
  constructor() { super("The app was updated while this page was open."); }
}

/** Satuan PDF 72 per inci, piksel CSS 96 per inci. */
const CSS_SCALE = 96 / 72;

async function loadLibrary() {
  const [{ getDocument, PDFWorker }, { default: Worker }] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker"),
  ]).catch(() => { throw new OutdatedAppError(); });
  const port = new Worker();
  // Pustakanya menunggu selamanya kalau file worker tidak ada, jadi kabarnya diteruskan dari sini.
  const broken = new Promise<never>((_, reject) => {
    port.addEventListener("error", () => {
      library = undefined;
      port.terminate();
      reject(new OutdatedAppError());
    }, { once: true });
  });
  broken.catch(() => {});
  // Satu worker untuk semua preview; menutup satu file tidak mematikannya.
  return { getDocument, worker: PDFWorker.create({ port }), broken };
}
let library: ReturnType<typeof loadLibrary> | undefined;

export async function openPdf(file: Blob): Promise<PdfFile> {
  library ??= loadLibrary();
  const { getDocument, worker, broken } = await library.catch((error: unknown) => {
    library = undefined;
    throw error;
  });
  const task = getDocument({ data: await file.arrayBuffer(), worker });
  const document = await Promise.race([task.promise, broken]);
  const pages = await Promise.all(Array.from({ length: document.numPages }, (_, i) => document.getPage(i + 1)));
  return {
    pages: pages.map((page) => {
      const { width, height } = page.getViewport({ scale: CSS_SCALE });
      return {
        width,
        height,
        render: async (canvas, scale, signal) => {
          const viewport = page.getViewport({ scale: CSS_SCALE * scale });
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const drawing = page.render({ canvas, viewport });
          const cancel = () => drawing.cancel();
          signal.addEventListener("abort", cancel, { once: true });
          try {
            await drawing.promise;
          } catch (error) {
            if (!signal.aborted) throw error;
          } finally {
            signal.removeEventListener("abort", cancel);
          }
        },
      };
    }),
    close: () => void task.destroy(),
  };
}
