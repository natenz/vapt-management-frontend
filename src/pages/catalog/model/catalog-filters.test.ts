import { describe, expect, it } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import type { AssetType } from "@/shared/lib/asset-type";
import {
  applyCatalogFilters,
  getSeverityOptions,
  getTypeOptions,
  hasAnyFilter,
  parseCatalogFilters,
  parseCatalogView,
  parsePageSize,
  writeCatalogFilters,
  writeCatalogView,
  writePageSize,
} from "./catalog-filters";

const mockItems: CatalogVulna[] = [
  {
    vulna_id: 1,
    title: "SQL Injection",
    severity: "Critical",
    cvss_score: 9.8,
    remediation_recommendation: "Gunakan parameterized queries",
    status: "approved",
  },
  {
    vulna_id: 2,
    title: "Cross-Site Scripting (Reflected)",
    severity: "High",
    cvss_score: 7.5,
    remediation_recommendation: "Escape output HTML",
    status: "approved",
  },
  {
    vulna_id: 3,
    title: "Information Disclosure via Headers",
    severity: "Low",
    cvss_score: 3.1,
    remediation_recommendation: "Hapus header Server dan X-Powered-By",
    status: "pending",
  },
];

describe("catalog-filters", () => {
  it("menyaring vulnerability berdasarkan pencarian teks", () => {
    const resSql = applyCatalogFilters(mockItems, { search: "sql", severities: [], types: [] });
    expect(resSql).toHaveLength(1);
    expect(resSql[0]?.title).toBe("SQL Injection");

    const resRec = applyCatalogFilters(mockItems, { search: "parameterized", severities: [], types: [] });
    expect(resRec).toHaveLength(1);
  });

  it("pencarian membaca teks tanpa penanda formatnya", () => {
    const item = (extra: Partial<CatalogVulna>): CatalogVulna => ({ vulna_id: 9, title: "X", severity: "Low", status: "approved", ...extra });
    const found = (extra: Partial<CatalogVulna>, search: string) => applyCatalogFilters([item(extra)], { search, severities: [], types: [] }).length === 1;
    expect(found({ remediation_recommendation: "Pakai [b]param[/b]eterized query" }, "parameterized query")).toBe(true);
    expect(found({ description: "Buka [code]/login[/code] lalu kirim" }, "/login lalu")).toBe(true);
    expect(found({ remediation_recommendation: "[code]x[/code]", description: "[b]y[/b]" }, "code")).toBe(false);
    expect(found({ remediation_recommendation: "[code]x[/code]", description: "[b]y[/b]" }, "[b]")).toBe(false);
    // Tanda kurung yang memang ditulis tetap ketemu.
    expect(found({ description: "arr[b] <img src=x onerror=alert(1)>" }, "arr[b] <img")).toBe(true);
  });

  it("menyaring vulnerability berdasarkan severity", () => {
    const resSev = applyCatalogFilters(mockItems, { search: "", severities: ["Critical", "High"], types: [] });
    expect(resSev).toHaveLength(2);
  });

  it("menghitung opsi severity faset", () => {
    const opts = getSeverityOptions(mockItems);
    expect(opts.find((o) => o.value === "Critical")?.count).toBe(1);
    expect(opts.find((o) => o.value === "High")?.count).toBe(1);
    expect(opts.find((o) => o.value === "Low")?.count).toBe(1);
    expect(opts.find((o) => o.value === "Medium")?.count).toBe(0);
  });

  it("melakukan sinkronisasi URLSearchParams dan pageSize", () => {
    const params = new URLSearchParams("q=xss&severity=High&per=50");
    const parsed = parseCatalogFilters(params);
    expect(parsed.search).toBe("xss");
    expect(parsed.severities).toEqual(["High"]);
    expect(parsePageSize(params)).toBe(50);

    const written = writeCatalogFilters(parsed);
    expect(written.get("q")).toBe("xss");
    expect(written.get("severity")).toBe("High");

    const writtenPage = writePageSize(50, new URLSearchParams());
    expect(writtenPage.get("per")).toBe("50");
  });

  it("mendeteksi apakah ada filter aktif", () => {
    expect(hasAnyFilter({ search: "", severities: [], types: [] })).toBe(false);
    expect(hasAnyFilter({ search: "a", severities: [], types: [] })).toBe(true);
    expect(hasAnyFilter({ search: "", severities: ["High"], types: [] })).toBe(true);
  });
});

describe("saringan tipe asset", () => {
  const typed = (vulna_id: number, asset_types: string[]): CatalogVulna => ({ vulna_id, title: `Entri ${vulna_id}`, severity: "High", status: "approved", asset_types });
  const items = [typed(1, ["web", "api"]), typed(2, ["mobile"]), typed(3, []), typed(4, ["network"]), typed(5, ["web"])];
  const ids = (types: AssetType[]) => applyCatalogFilters(items, { search: "", severities: [], types }).map((c) => c.vulna_id);

  it("menyisakan entri yang berlaku untuk salah satu tipe terpilih; entri untuk semua tipe selalu ikut", () => {
    expect(ids([])).toEqual([1, 2, 3, 4, 5]);
    expect(ids(["web"])).toEqual([1, 3, 5]);
    expect(ids(["web", "mobile"])).toEqual([1, 2, 3, 5]);
  });

  it("menghitung entri per tipe; yang untuk semua tipe dihitung di tiap tipe", () => {
    expect(getTypeOptions(items)).toEqual([
      { value: "web", label: "Web", count: 3 },
      { value: "api", label: "API", count: 2 },
      { value: "mobile", label: "Mobile", count: 2 },
      { value: "network", label: "Network", count: 2 },
    ]);
  });

  it("URL memakai daftar dipisah koma berurutan sesuai daftar tipe, membuang nilai asing, dan tetap membaca satu nilai", () => {
    expect(parseCatalogFilters(new URLSearchParams("type=mobile,web,iot")).types).toEqual(["web", "mobile"]);
    expect(parseCatalogFilters(new URLSearchParams("type=mobile")).types).toEqual(["mobile"]);
    expect(parseCatalogFilters(new URLSearchParams("q=x")).types).toEqual([]);
    expect(writeCatalogFilters({ search: "", severities: [], types: ["web", "mobile"] }).get("type")).toBe("web,mobile");
    expect(writeCatalogFilters({ search: "", severities: [], types: [] }, new URLSearchParams("type=web")).has("type")).toBe(false);
  });

  it("dihitung sebagai filter aktif", () => {
    expect(hasAnyFilter({ search: "", severities: [], types: ["web"] })).toBe(true);
  });
});

describe("parseCatalogView / writeCatalogView", () => {
  it("default ke Disetujui dan menolak status yang tidak diizinkan peran", () => {
    expect(parseCatalogView(new URLSearchParams(), ["approved", "pending"])).toBe("approved");
    expect(parseCatalogView(new URLSearchParams("status=pending"), ["approved", "pending"])).toBe("pending");
    expect(parseCatalogView(new URLSearchParams("status=submissions"), ["approved", "pending"])).toBe("approved");
  });

  it("menghapus param saat kembali ke Disetujui dan mempertahankan param lain", () => {
    const base = new URLSearchParams("q=sql");
    expect(writeCatalogView("pending", base).toString()).toBe("q=sql&status=pending");
    expect(writeCatalogView("approved", new URLSearchParams("q=sql&status=pending")).toString()).toBe("q=sql");
  });
});
