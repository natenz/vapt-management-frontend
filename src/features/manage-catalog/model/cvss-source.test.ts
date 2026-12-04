import { describe, expect, it } from "vitest";
import type { CatalogVulna, NvdResult } from "@/entities/catalog";
import { matchNvdSource, optionKey } from "./cvss-source";

const NVD = "CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N";
const CNA = "CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:U/C:N/I:L/A:N";
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

const option = (version: string, vector: string, score: number, source: string) => ({ version, vector, score, severity: "Medium", source, type: "Secondary" });
const result: NvdResult = {
  cve_id: "CVE-2025-5628", description: "x", cwes: [], fetched_at: "2026-12-04T03:00:00Z", from_cache: false, stale: false,
  options: [option("3.1", NVD, 5.4, "nvd@nist.gov"), option("3.1", CNA, 3.5, "cna@vuldb.com"), option("4.0", V40, 5.1, "cna@vuldb.com")],
};
const form = { cve_id: "cve-2025-5628", cvss_vector: NVD, cvss_base_score: "" };

describe("sumber CVSS yang boleh diklaim dari NVD", () => {
  it("vector yang sama persis dengan pilihan NVD", () => {
    expect(matchNvdSource(form, { result })).toEqual({ source: "nvd@nist.gov", fetchedAt: "2026-12-04T03:00:00Z", key: optionKey(result.options[0]!) });
  });

  it("urutan metrik dan spasi tempelan tidak berpengaruh", () => {
    expect(matchNvdSource({ ...form, cvss_vector: " CVSS:3.1/A:N/I:L/C:L/S:C/UI:R/PR:L/AC:L/AV:N\n" }, { result })?.source).toBe("nvd@nist.gov");
  });

  it("vector diubah, atau CVE diganti, berarti manual", () => {
    expect(matchNvdSource({ ...form, cvss_vector: NVD.replace("C:L", "C:H") }, { result })).toBeNull();
    expect(matchNvdSource({ ...form, cve_id: "CVE-2021-44228" }, { result })).toBeNull();
    expect(matchNvdSource({ ...form, cvss_vector: "" }, { result })).toBeNull();
  });

  it("v4.0 menuntut skor yang sama", () => {
    const v4 = { ...form, cvss_vector: V40, cvss_base_score: "5,1" };
    expect(matchNvdSource(v4, { result })?.source).toBe("cna@vuldb.com");
    expect(matchNvdSource({ ...v4, cvss_base_score: "9.9" }, { result })).toBeNull();
  });

  it("dua sumber dengan vector sama: pilihan yang diklik menang", () => {
    const twin: NvdResult = { ...result, options: [option("3.1", NVD, 5.4, "nvd@nist.gov"), option("3.1", NVD, 5.4, "cna@vuldb.com")] };
    expect(matchNvdSource(form, { result: twin })?.source).toBe("nvd@nist.gov");
    expect(matchNvdSource(form, { result: twin, picked: optionKey(twin.options[1]!) })?.source).toBe("cna@vuldb.com");
  });

  const stored: CatalogVulna = { vulna_id: 1, title: "XSS", severity: "Medium", status: "approved", cve_id: "CVE-2025-5628", cvss_vector: NVD, cvss_score: 5.4, cvss_source: "nvd@nist.gov", nvd_fetched_at: "2026-11-20T03:00:00Z" };

  it("entri tersimpan tetap membawa sumbernya tanpa perlu mengambil ulang", () => {
    expect(matchNvdSource(form, { stored })).toMatchObject({ source: "nvd@nist.gov", fetchedAt: "2026-11-20T03:00:00Z" });
  });

  it("pilihan yang sama dengan entri tersimpan mempertahankan tanggal lamanya (seperti BE)", () => {
    expect(matchNvdSource(form, { stored, result })?.fetchedAt).toBe("2026-11-20T03:00:00Z");
    expect(matchNvdSource({ ...form, cvss_vector: CNA }, { stored, result })?.fetchedAt).toBe("2026-12-04T03:00:00Z");
  });
});
