import { describe, expect, it } from "vitest";
import { cvssSummary } from "./cvss-display";
import type { Finding } from "./types";

const f = (extra: Partial<Finding>) => ({ vulna_id: 1, ...extra }) as Finding;
const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";

describe("cvssSummary: satu baris CVSS untuk daftar temuan dan report", () => {
  it("skor terstruktur dengan rating dari BE", () => {
    expect(cvssSummary(f({ cvss_base_score: 8.1, cvss_rating: "High", cvss_vector: V31 }))).toBe("CVSS 8.1 (High)");
  });

  it("menghitung rating sendiri bila BE tidak mengirimnya, dan skor bulat tampil satu desimal", () => {
    expect(cvssSummary(f({ cvss_base_score: 10 }))).toBe("CVSS 10.0 (Critical)");
    expect(cvssSummary(f({ cvss_base_score: 0 }))).toBe("CVSS 0.0 (None)");
  });

  it("temuan lama tanpa skor terstruktur memakai teks lama apa adanya", () => {
    expect(cvssSummary(f({ cvss_score: "belum dinilai" }))).toBe("CVSS belum dinilai");
    expect(cvssSummary(f({ cvss_score: "  8.1 — vector  " }))).toBe("CVSS 8.1 — vector");
  });

  it("tanpa CVSS sama sekali tidak ada ringkasan", () => {
    expect(cvssSummary(f({}))).toBeNull();
    expect(cvssSummary(f({ cvss_score: "  ", cvss_base_score: null }))).toBeNull();
  });
});
