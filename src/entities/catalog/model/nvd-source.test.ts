import { describe, expect, it } from "vitest";
import { catalogCvssOrigin, nvdSourceLabel } from "./nvd-source";

describe("nama sumber penilaian NVD", () => {
  it.each([
    ["nvd@nist.gov", "NVD"],
    ["cna@vuldb.com", "vuldb.com"],
    ["134c704f-9b21-4f2e-91b3-4a467353bcc0", "Other source (134c704f)"],
  ])("%s -> %s", (source, label) => {
    expect(nvdSourceLabel(source)).toBe(label);
  });
});

describe("asal CVSS entri katalog di tabel", () => {
  const base = { cvss_score: 5.4, cvss_source: null, nvd_fetched_at: null };

  it("dari NVD menyebut sumber dan tanggal ambil", () => {
    expect(catalogCvssOrigin({ ...base, cvss_source: "nvd@nist.gov", nvd_fetched_at: "2026-12-04T03:00:00Z" })).toBe("NVD, 4 Dec 2026");
  });

  it("tanpa tanggal ambil cukup nama sumbernya", () => {
    expect(catalogCvssOrigin({ ...base, cvss_source: "cna@vuldb.com" })).toBe("vuldb.com");
  });

  it("skor tanpa sumber berarti isian manual, tanpa skor tidak ada keterangan", () => {
    expect(catalogCvssOrigin(base)).toBe("Manual");
    expect(catalogCvssOrigin({ cvss_score: null })).toBeNull();
  });
});
