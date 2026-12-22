import { afterEach, describe, expect, it, vi } from "vitest";

const pdf = vi.hoisted(() => ({
  workers: [] as EventTarget[],
  /** Worker rusak tidak pernah menjawab, seperti pustaka aslinya. */
  answers: true,
}));

vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker", () => ({
  default: class extends EventTarget {
    constructor() { super(); pdf.workers.push(this); }
    terminate() {}
  },
}));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  PDFWorker: { create: ({ port }: { port: EventTarget }) => ({ port }) },
  getDocument: () => ({
    promise: pdf.answers ? Promise.resolve({ numPages: 0 }) : new Promise(() => {}),
    destroy: () => Promise.resolve(),
  }),
}));

import { OutdatedAppError, openPdf } from "./pdf";

const file = () => new Blob(["%PDF"]);

afterEach(() => { pdf.answers = true; });

describe("openPdf", () => {
  it("melapor kalau file worker gagal dimuat, lalu memakai worker baru di percobaan berikutnya", async () => {
    pdf.answers = false;
    const opening = openPdf(file());
    const outcome = expect(opening).rejects.toBeInstanceOf(OutdatedAppError);
    await vi.waitFor(() => expect(pdf.workers).toHaveLength(1));
    pdf.workers[0]!.dispatchEvent(new Event("error"));
    await outcome;

    pdf.answers = true;
    await expect(openPdf(file())).resolves.toMatchObject({ pages: [] });
    expect(pdf.workers).toHaveLength(2);
    // Yang sehat dipakai bersama.
    await openPdf(file());
    expect(pdf.workers).toHaveLength(2);
  }, 5000);
});
