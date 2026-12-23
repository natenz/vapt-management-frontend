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

import { OutdatedAppError, openPdf, readHeadings } from "./pdf";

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

/** Halaman A4: 842 poin tinggi, 0 di bawah. Skala 96/72 seperti di aplikasi. */
const page = { getViewport: ({ scale }: { scale: number }) => ({ convertToViewportPoint: (x: number, y: number) => [x * scale, (842 - y) * scale] }) };
type Bookmarks = Parameters<typeof readHeadings>[0];
const document = (outline: unknown, named: Record<string, unknown> = {}) =>
  ({
    getOutline: async () => outline,
    getDestination: async (name: string) => named[name] ?? null,
    getPageIndex: async (ref: { num: number }) => {
      if (ref.num < 0) throw new Error("no such page");
      return ref.num;
    },
  }) as unknown as Bookmarks;
const read = (doc: Bookmarks) => readHeadings(doc, Array(3).fill(page));

describe("readHeadings", () => {
  it("judul berikut anaknya, dengan jarak dari atas halaman dalam piksel CSS", async () => {
    const doc = document([
      { title: "EXECUTIVE SUMMARY ", dest: [{ num: 0 }, { name: "XYZ" }, 72, 770, 0], items: [{ title: "1.1 Pendahuluan", dest: "satu", items: [] }] },
      { title: "METODE", dest: [{ num: 2 }, { name: "Fit" }], items: [] },
    ], { satu: [{ num: 1 }, { name: "XYZ" }, 100, 542, 0] });
    expect(await read(doc)).toEqual([
      { title: "EXECUTIVE SUMMARY", page: 0, top: 96 },
      { title: "1.1 Pendahuluan", page: 1, top: 400 },
      { title: "METODE", page: 2, top: 0 },
    ]);
  });

  it("tanpa daftar isi, dan tujuan yang rusak dilewati", async () => {
    expect(await read(document(null))).toEqual([]);
    const broken = document([
      { title: "Rusak", dest: [{ num: -1 }, { name: "XYZ" }, 0, 10, 0], items: [{ title: "Anak", dest: [{ num: 1 }, { name: "XYZ" }, 0, 842, 0], items: [] }] },
      { title: "Tanpa tujuan", dest: null, items: [] },
      { title: "Nama hilang", dest: "x", items: [] },
    ]);
    expect(await read(broken)).toEqual([{ title: "Anak", page: 1, top: 0 }]);
  });
});
