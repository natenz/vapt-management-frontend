import { describe, expect, it } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import { catalogFormDefaults, catalogFormSchema, normalizeCveId, toCatalogInput } from "./catalog-form";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N";
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

const entry: CatalogVulna = {
  vulna_id: 1, title: "XSS", severity: "Medium", status: "approved", description: "d", remediation_recommendation: "r",
  cvss_score: 5.4, cvss_version: "3.1", cvss_vector: V31, cve_id: "CVE-2025-5628", cvss_source: "nvd@nist.gov",
  impact: "i", references: "ref", cwe: "CWE-79",
};
const values = { title: "XSS", severity: "Medium" as const, asset_types: [] as ("web" | "api" | "mobile" | "network")[], cve_id: "", cvss_vector: "", cvss_base_score: "", description: "", remediation_recommendation: "", impact: "", references: "", cwe: "" };

describe("form katalog: ID CVE", () => {
  it("dirapikan jadi huruf besar tanpa spasi tepi", () => {
    expect(normalizeCveId("  cve-2025-5628 ")).toBe("CVE-2025-5628");
  });

  it("boleh kosong, tetapi bentuk yang salah ditolak", () => {
    expect(catalogFormSchema.safeParse(values).success).toBe(true);
    expect(catalogFormSchema.safeParse({ ...values, cve_id: "cve-2025-5628" }).success).toBe(true);
    const bad = catalogFormSchema.safeParse({ ...values, cve_id: "CVE-12" });
    expect(bad.error?.issues[0]?.message).toBe("Invalid CVE format (example: CVE-2021-44228).");
  });
});

describe("form katalog: isian awal", () => {
  it("entri baru kosong", () => {
    expect(catalogFormDefaults()).toMatchObject({ title: "", severity: undefined, cve_id: "", cvss_vector: "", cvss_base_score: "" });
  });

  it("vector v3.x tidak membawa skor hitungan sebagai skor ketikan", () => {
    expect(catalogFormDefaults(entry)).toEqual({
      title: "XSS", severity: "Medium", asset_types: [], cve_id: "CVE-2025-5628", cvss_vector: V31, cvss_base_score: "", description: "d", remediation_recommendation: "r", impact: "i", references: "ref", cwe: "CWE-79",
    });
  });

  it("hanya skor manual yang diisikan (dibulatkan satu desimal); skor milik vector tidak", () => {
    expect(catalogFormDefaults({ ...entry, cvss_vector: V40, cvss_score: 5.1 }).cvss_base_score).toBe("");
    expect(catalogFormDefaults({ ...entry, cvss_vector: null, cvss_score: 5.25 }).cvss_base_score).toBe("5.3");
  });

  it("severity data lama yang beda kapital dikenali, yang tidak dikenal dikosongkan", () => {
    expect(catalogFormDefaults({ ...entry, severity: "high" }).severity).toBe("High");
    expect(catalogFormDefaults({ ...entry, severity: "Parah" }).severity).toBeUndefined();
  });
});

describe("form katalog: payload simpan", () => {
  it("mengirim seluruh isian karena PUT mengganti isi entri", () => {
    expect(toCatalogInput({ ...values, description: "d", remediation_recommendation: "r", impact: "i", references: "ref", cwe: "CWE-79", cve_id: " cve-2025-5628 ", cvss_vector: V31 }, "nvd@nist.gov")).toEqual({
      title: "XSS", severity: "Medium", asset_types: [], description: "d", remediation_recommendation: "r", impact: "i", references: "ref", cwe: "CWE-79", cve_id: "CVE-2025-5628", cvss_source: "nvd@nist.gov", cvss_vector: V31,
    });
  });

  it("tipe asset dimuat dari entri dan dikirim urut tetap", () => {
    expect(catalogFormDefaults({ ...entry, asset_types: ["mobile", "web"] }).asset_types).toEqual(["web", "mobile"]);
    expect(toCatalogInput({ ...values, asset_types: ["network", "api"] }, null).asset_types).toEqual(["api", "network"]);
  });

  it("v4.0 cukup vector-nya, skor dihitung BE", () => {
    const sent = toCatalogInput({ ...values, cvss_vector: V40, cvss_base_score: "5.1" }, "cna@vuldb.com");
    expect(sent).toMatchObject({ cvss_vector: V40, cvss_source: "cna@vuldb.com" });
    expect(sent).not.toHaveProperty("cvss_score");
  });

  it("tanpa CVE dan tanpa sumber, kuncinya tidak dikirim", () => {
    const sent = toCatalogInput(values, null);
    for (const key of ["cve_id", "cvss_source", "cvss_vector", "cvss_score"]) expect(sent).not.toHaveProperty(key);
  });
});
