import { describe, expect, it } from "vitest";
import { catalogCvssSummary } from "./cvss-display";
import type { CatalogVulna } from "./types";

const c = (extra: Partial<CatalogVulna>) => ({ vulna_id: 1, title: "XSS", severity: "High", status: "approved", ...extra }) as CatalogVulna;

describe("catalogCvssSummary", () => {
  it("skor dengan rating dari BE, atau dihitung bila BE tidak mengirimnya", () => {
    expect(catalogCvssSummary(c({ cvss_score: 9.8, cvss_rating: "Critical" }))).toBe("CVSS 9.8 (Critical)");
    expect(catalogCvssSummary(c({ cvss_score: 5.3 }))).toBe("CVSS 5.3 (Medium)");
    expect(catalogCvssSummary(c({ cvss_score: 10 }))).toBe("CVSS 10.0 (Critical)");
    expect(catalogCvssSummary(c({ cvss_score: 0 }))).toBe("CVSS 0.0 (None)");
  });
  it("tanpa skor tidak ada ringkasan", () => {
    expect(catalogCvssSummary(c({}))).toBeNull();
    expect(catalogCvssSummary(c({ cvss_score: null }))).toBeNull();
  });
});
