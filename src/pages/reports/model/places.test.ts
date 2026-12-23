import { describe, expect, it, vi } from "vitest";
import type { Finding } from "@/entities/finding";
import { buildOutline } from "./parts";
import { findParts } from "./places";
import type { PdfFile } from "./pdf";

const ASSETS = [{ assets_id: 6, asset_name: "Active Directory", asset_type: "network" }];
const finding = (vulna_id: number, finding_code: string) => ({ vulna_id, finding_code, asset_id: 6, custom_title: "x", severity: "High", status: "open" }) as Finding;
const items = (findings: Finding[]) =>
  buildOutline({ parts: [], findings, assets: ASSETS, includeClosed: true }).flatMap((c) => c.items);

/** Judul dari PDF report yang sebenarnya (Gotenberg 9.16). */
const HEADINGS = [
  ["LEMBAR PENGESAHAN", 1, 72], ["KERAHASIAAN DOKUMEN", 2, 72], ["HALAMAN PENGENDALIAN DOKUMEN", 3, 72], ["DAFTAR ISI", 4, 72],
  ["EXECUTIVE SUMMARY", 7, 72], ["1.1 Pendahuluan", 7, 112], ["1.2 Ringkasan Proyek", 7, 480], ["1.3 Ringkasan Metode Pekerjaan", 8, 120],
  ["1.4 Ringkasan Temuan (Vulnerabilities)", 9, 120], ["A. Active Directory Network Infrastructure Findings", 10, 260],
  ["METODE PEKERJAAN", 13, 72], ["2.1 Planning & Preparation", 13, 430], ["2.2 Reconnaissance", 14, 100], ["2.3 Scanning dan Enumeration", 14, 380],
  ["2.4 Vulnerability Assessment", 14, 700], ["2.5 Exploitation", 15, 140], ["2.6 Reporting", 15, 330],
  ["FINDINGS DAN REKOMENDASI", 16, 72], ["3.1 Network Active Directory", 16, 800], ["LGS-H-003", 17, 350], ["LGS-M-003", 18, 540],
] as const;

function pdf(headings: readonly (readonly [string, number, number])[] = HEADINGS, find = vi.fn(async (text: string) => (text === "PERNYATAAN" ? 340 : undefined))) {
  const page = { width: 794, height: 1123, render: async () => {}, find };
  return { find, file: { pages: Array.from({ length: 20 }, () => page), headings: async () => headings.map(([title, at, top]) => ({ title, page: at, top })), close: () => {} } satisfies PdfFile };
}

describe("findParts", () => {
  it("menemukan semua bagian di PDF, urut seperti di dokumen", async () => {
    const places = await findParts(pdf().file, items([finding(1, "LGS-H-003"), finding(2, "LGS-M-003")]));
    expect(places.map((p) => [p.part, p.page, p.top])).toEqual([
      ["details", 0, 0], ["confidentiality", 2, 72], ["statement", 2, 340],
      // Halaman pengendalian dokumen juga bagian dari Report details.
      ["details", 3, 72],
      ["introduction", 7, 112], ["project_summary", 7, 480], ["method_summary", 8, 120], ["findings_summary", 9, 120],
      ["planning", 13, 430], ["reconnaissance", 14, 100], ["scanning", 14, 380], ["assessment", 14, 700], ["exploitation", 15, 140], ["reporting", 15, 330],
      ["finding:1", 17, 350], ["finding:2", 18, 540],
    ]);
  });

  it("yang tidak ada di PDF dilewati: temuan yang tidak dicetak, tanpa kode, dan judul yang diganti", async () => {
    const places = await findParts(pdf([["KERAHASIAAN DOKUMEN", 2, 72], ["LGS-H-003", 17, 350], ["", 18, 10]], vi.fn(async () => undefined)).file, items([finding(1, "LGS-H-003"), finding(2, "LGS-L-009"), finding(3, "")]));
    expect(places.map((p) => p.part)).toEqual(["details", "confidentiality", "finding:1"]);
  });

  it("judul yang sama dua kali: yang pertama yang dipakai", async () => {
    const places = await findParts(pdf([["2.1 Planning", 13, 430], ["2.1 Lain", 14, 10]]).file, items([]));
    expect(places.filter((p) => p.part === "planning")).toEqual([{ part: "planning", page: 13, top: 430 }]);
  });
});
