import { afterEach, describe, expect, it, vi } from "vitest";
import { getNvdStatus, importCatalog, lookupCve, lookupCwe, updateCatalog } from "./index";

function respond(data: unknown) {
  const fetchMock = vi.fn(async (_url: URL, _init?: RequestInit) => new Response(JSON.stringify({ success: true, message: "ok", data }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const call = () => ({ path: fetchMock.mock.calls[0]![0].pathname, init: fetchMock.mock.calls[0]![1]! });
  return call;
}

afterEach(() => vi.unstubAllGlobals());

describe("API katalog untuk NVD", () => {
  it("membaca status fitur", async () => {
    const call = respond({ enabled: true });
    await expect(getNvdStatus()).resolves.toEqual({ enabled: true });
    expect(call().path).toMatch(/\/nvd\/status$/);
  });

  it("mengambil satu CVE, ID-nya dikodekan di path", async () => {
    const call = respond({ cve_id: "CVE-2025-5628", description: "x", cwes: [], options: [], fetched_at: "2026-12-04T03:00:00Z", from_cache: false, stale: false });
    await expect(lookupCve("CVE-2025-5628")).resolves.toMatchObject({ cve_id: "CVE-2025-5628", stale: false });
    expect(call().path).toMatch(/\/nvd\/cves\/CVE-2025-5628$/);
  });

  it("menyimpan perubahan entri dengan PUT", async () => {
    const call = respond({ vulna_id: 3, title: "XSS", severity: "Medium", cve_id: "CVE-2025-5628", cvss_source: "nvd@nist.gov", nvd_fetched_at: "2026-12-04T03:00:00Z" });
    await expect(updateCatalog(3, { title: "XSS", severity: "Medium" })).resolves.toMatchObject({ cvss_source: "nvd@nist.gov" });
    expect(call().path).toMatch(/\/catalog-vulnas\/3$/);
    expect(call().init.method).toBe("PUT");
  });
});

describe("API katalog untuk impor dan CWE", () => {
  it("mengunggah CSV sebagai multipart; pratinjau memakai dry_run", async () => {
    const result = { dry_run: true, new: 0, duplicate: 0, invalid: 0, imported: 0, rows: [] };
    const call = respond(result);
    const file = new File(["Title,Severity"], "k.csv", { type: "text/csv" });
    await expect(importCatalog(file, true)).resolves.toEqual(result);
    expect(call().path).toMatch(/\/catalog-vulnas\/import$/);
    expect(call().init.method).toBe("POST");
    expect((call().init.body as FormData).get("file")).toBeInstanceOf(File);
    expect((call().init.headers as Headers).get("Content-Type")).toBeNull();
  });

  it("mengambil satu CWE", async () => {
    const call = respond({ cwe: "CWE-89", title: "t", description: "d", impact: "i", recommendation: "r", references: "x", fetched_at: "2026-12-08T00:00:00Z", from_cache: false, stale: false });
    await expect(lookupCwe("CWE-89")).resolves.toMatchObject({ cwe: "CWE-89" });
    expect(call().path).toMatch(/\/cwe\/weaknesses\/CWE-89$/);
  });
});
