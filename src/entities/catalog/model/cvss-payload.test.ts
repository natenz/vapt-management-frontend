import { describe, expect, it } from "vitest";
import { catalogCvssFormValues, toCatalogCvssPayload } from "./cvss-payload";
import type { CatalogVulna } from "./types";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

describe("toCatalogCvssPayload (katalog diganti penuh, nama field skornya cvss_score)", () => {
  it.each([
    ["tanpa CVSS", { cvss_vector: "", cvss_base_score: "" }, {}],
    ["skor manual", { cvss_vector: "", cvss_base_score: "5,5" }, { cvss_score: 5.5 }],
    ["vektor v3.x, skor dihitung BE", { cvss_vector: ` ${V31}\n`, cvss_base_score: "1" }, { cvss_vector: V31 }],
    ["vektor v4.0 dengan skor", { cvss_vector: V40, cvss_base_score: "5.1" }, { cvss_vector: V40, cvss_score: 5.1 }],
    ["isian rusak", { cvss_vector: "CVSS:3.1/AV:N", cvss_base_score: "" }, {}],
  ])("%s", (_name, values, want) => {
    expect(toCatalogCvssPayload(values)).toEqual(want);
  });
});

describe("catalogCvssFormValues: isian form temuan dari entri katalog", () => {
  const base = { vulna_id: 1, title: "XSS", severity: "High", status: "approved" } as CatalogVulna;
  it("entri dengan vektor", () => {
    expect(catalogCvssFormValues({ ...base, cvss_score: 8.1, cvss_vector: V31 })).toEqual({ cvss_vector: V31, cvss_base_score: "8.1" });
  });
  it("entri hanya skor, dan entri tanpa CVSS", () => {
    expect(catalogCvssFormValues({ ...base, cvss_score: 5 })).toEqual({ cvss_vector: "", cvss_base_score: "5" });
    expect(catalogCvssFormValues({ ...base, cvss_score: 0 })).toEqual({ cvss_vector: "", cvss_base_score: "0" });
    expect(catalogCvssFormValues(base)).toEqual({ cvss_vector: "", cvss_base_score: "" });
  });
});
