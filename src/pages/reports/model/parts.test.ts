import { describe, expect, it } from "vitest";
import type { Finding } from "@/entities/finding";
import { buildOutline, findingIdOf, progressOf, searchOutline } from "./parts";

const finding = (vulna_id: number, asset_id: number, severity: string, status = "open") =>
  ({ vulna_id, asset_id, severity, status, custom_title: `Temuan ${vulna_id}`, finding_code: `ABC-${vulna_id}` }) as Finding;
const assets = [
  { assets_id: 7, asset_name: "Portal", asset_type: "web" },
  { assets_id: 3, asset_name: "API", asset_type: "api" },
];
const findings = [finding(1, 3, "Critical"), finding(2, 7, "Low", "closed"), finding(3, 7, "High")];
const parts = [
  { part: "details", status: "finished" as const, text: null, template_text: null, revision: 0 },
  { part: "finding:2", status: "finished" as const, text: null, template_text: null, revision: 0 },
  { part: "finding:3", status: "needs_improvement" as const, text: null, template_text: null, revision: 0 },
];
const outline = (over = {}) => buildOutline({ parts, findings, assets, includeClosed: true, ...over });

describe("daftar isi editor", () => {
  it("bab dari template, lalu temuan urut asset seperti di dokumen dan yang terparah dulu", () => {
    const chapters = outline();
    expect(chapters.map((c) => [c.title, c.items.length])).toEqual([["Report", 3], ["1 Executive summary", 4], ["2 Work method", 6], ["3 Findings", 3]]);
    expect(chapters[3]!.items.map((i) => [i.part, i.status])).toEqual([
      ["finding:3", "needs_improvement"], ["finding:2", "finished"], ["finding:1", "in_progress"],
    ]);
  });

  it("report satu asset hanya menampilkan temuan asset itu", () => {
    expect(outline({ assetId: 3 })[3]!.items.map((i) => i.part)).toEqual(["finding:1"]);
  });

  it("temuan tertutup yang tidak dicetak ditandai dan tidak ikut dihitung", () => {
    const all = (o: ReturnType<typeof outline>) => progressOf(o.flatMap((c) => c.items));
    expect(all(outline())).toEqual({ finished: 2, total: 16 });
    const without = outline({ includeClosed: false });
    expect(without[3]!.items.map((i) => i.excluded)).toEqual([false, true, false]);
    expect(all(without)).toEqual({ finished: 1, total: 15 });
  });

  it("mencari nama, nomor bab, atau kode temuan", () => {
    const names = (text: string) => searchOutline(outline(), text).flatMap((c) => c.items.map((i) => i.name));
    expect(names("abc-2")).toEqual(["Temuan 2"]);
    expect(names("2.5")).toEqual(["Exploitation"]);
    expect(names("SUMMARY")).toEqual(["Project summary", "Findings summary"]);
    expect(names("tidak ada")).toEqual([]);
  });

  it("nomor temuan dibaca dari nama bagiannya", () => {
    expect(findingIdOf("finding:12")).toBe(12);
    expect(findingIdOf("details")).toBeUndefined();
  });
});
