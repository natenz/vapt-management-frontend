import { DETAILS, type OutlineItem } from "./parts";
import type { PdfFile } from "./pdf";

/** Awal satu bagian report di halaman PDF; `top` dalam piksel CSS pada 100%. */
export type PartPlace = { part: string; page: number; top: number };

/** Judul di template yang tidak bernomor. Halaman pengendalian dokumen diisi lewat Report details. */
const TITLES: Record<string, string> = { "KERAHASIAAN DOKUMEN": "confidentiality", "HALAMAN PENGENDALIAN DOKUMEN": DETAILS };
/** Ditulis tebal di bawah kerahasiaan, bukan sebagai judul, jadi dicari dari teks halamannya. */
const STATEMENT = "PERNYATAAN";

/**
 * Letak tiap bagian, dibaca dari daftar judul yang ikut di dalam PDF: nomor subbab dan kode temuan. Bagian yang tidak
 * ditemukan tidak disebut, mis. temuan tertutup yang tidak dicetak.
 */
export async function findParts(pdf: PdfFile, items: OutlineItem[]): Promise<PartPlace[]> {
  const byNumber = new Map(items.flatMap((i) => (i.number ? [[i.number, i.part]] : [])));
  const byCode = new Map(items.flatMap((i) => (i.finding?.finding_code ? [[i.finding.finding_code, i.part]] : [])));
  const places: PartPlace[] = [{ part: DETAILS, page: 0, top: 0 }];
  const found = new Set<string>();
  for (const { title, page, top } of await pdf.headings()) {
    const part = TITLES[title] ?? byCode.get(title) ?? byNumber.get(title.split(" ")[0] ?? "");
    if (!part || found.has(part)) continue;
    found.add(part);
    places.push({ part, page, top });
    if (part !== "confidentiality") continue;
    const statement = await pdf.pages[page]?.find(STATEMENT);
    if (statement !== undefined) places.push({ part: "statement", page, top: statement });
  }
  return places.sort((a, b) => a.page - b.page || a.top - b.top);
}
