import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { CatalogPage } from "./catalog-page";

const log4j = { id: 1, cve_id: "CVE-2021-44228", severity: "Critical", cvss_score: 10, description: "Log4j JNDI", cwes: [502, 917], published_at: "2021-12-10T10:15:09Z" };
const rows = [
  { cwe_id: 79, name: "Cross-site Scripting", abstraction: "Base", mapping: "allowed", cve_count: 0, catalog_count: 1 },
  { cwe_id: 502, name: "Deserialization of Untrusted Data", abstraction: "Base", mapping: "allowed", cve_count: 1, catalog_count: 0 },
  { cwe_id: 20, name: "Improper Input Validation", abstraction: "Class", mapping: "discouraged", cve_count: 0, catalog_count: 0 },
];

function Url() {
  return <output aria-label="URL">{useLocation().search}</output>;
}

function mount(role: BuiltInRole, url: string) {
  useSession.setState({ token: "tok", user: sessionUserFor(role, 2) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
        <Url />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// Server tiruan lewat fetch: dipakai juga oleh komponen di dalam entities/catalog, tanpa impor internal slice.
const answers = new Map<string, unknown>();
const calls: { key: string; body?: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key);

beforeEach(() => {
  answers.clear();
  calls.length = 0;
  answers.set("GET /catalog-vulnas", []);
  answers.set("GET /cwes", rows);
  answers.set("GET /cwe-sync", { enabled: true, running: false, count: 3, version: "4.22", error: "" });
  answers.set("GET /cves", [log4j]);
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${new URL(String(input)).pathname.replace(/^\/api\/v1/, "")}`;
    calls.push({ key, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
    if (!answers.has(key)) return new Response(JSON.stringify({ success: false, message: `tidak ditiru: ${key}` }), { status: 404 });
    return new Response(JSON.stringify({ success: true, message: "ok", data: answers.get(key) }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  useSession.getState().clear();
  vi.unstubAllGlobals();
});

describe("tab CWE", () => {
  it("menampilkan pustaka, menyaring yang boleh dipakai, dan membuka CVE milik sebuah CWE", async () => {
    answers.set("GET /cwes/502", { ...rows[1], description: "Deserializes untrusted data.", impact: "", recommendation: "", cves: [log4j], catalog: [] });
    mount("tech_lead", "/catalog?section=cwe");
    expect(await screen.findByText("Improper Input Validation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Allowed for mapping" }));
    expect(screen.queryByText("Improper Input Validation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Deserialization of Untrusted Data"));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("button", { name: "CVE-2021-44228" })).toBeInTheDocument();
    expect(screen.getByLabelText("URL")).toHaveTextContent("cwe=502");
  });

  it("Sync hanya untuk yang boleh mengubah katalog", async () => {
    const running = { enabled: true, running: true, count: 3, version: "4.22", error: "" };
    answers.set("POST /cwe-sync", running);
    mount("tech_lead", "/catalog?section=cwe");
    fireEvent.click(await screen.findByRole("button", { name: "Sync from MITRE" }));
    expect(await screen.findByRole("button", { name: /Downloading/ })).toBeInTheDocument();
    cleanup();
    mount("pentester", "/catalog?section=cwe");
    await screen.findByText("Improper Input Validation");
    expect(screen.queryByRole("button", { name: "Sync from MITRE" })).not.toBeInTheDocument();
  });
});

describe("tab CVE", () => {
  it("menampilkan tipe asset tiap CVE dan bisa disaring", async () => {
    answers.set("GET /cves", [
      { ...log4j, asset_types: ["web"] },
      { ...log4j, id: 2, cve_id: "CVE-2019-11510", asset_types: ["network"] },
      { ...log4j, id: 3, cve_id: "CVE-2017-5638", asset_types: [] },
    ]);
    mount("tech_lead", "/catalog?section=cve");
    expect(await screen.findByRole("button", { name: "CVE-2019-11510" })).toBeInTheDocument();
    expect(screen.getByText("All types")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filter Asset type" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Web/ }));
    expect(screen.queryByRole("button", { name: "CVE-2019-11510" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CVE-2021-44228" })).toBeInTheDocument();
    // Yang berlaku untuk semua tipe tetap ikut.
    expect(screen.getByRole("button", { name: "CVE-2017-5638" })).toBeInTheDocument();
  });

  it("menyaring severity lewat filter yang sama bentuknya", async () => {
    answers.set("GET /cves", [
      { ...log4j, severity: "Critical" },
      { ...log4j, id: 2, cve_id: "CVE-2019-11510", severity: "Medium" },
    ]);
    mount("tech_lead", "/catalog?section=cve");
    expect(await screen.findByRole("button", { name: "CVE-2019-11510" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Severity" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filter Severity" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Medium/ }));
    expect(screen.queryByRole("button", { name: "CVE-2021-44228" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CVE-2019-11510" })).toBeInTheDocument();
  });

  it("menambah CVE dari NVD, dan CWE yang dibuang tidak ikut disimpan", async () => {
    answers.set("GET /nvd/cves/CVE-2023-46604", {
      cve_id: "CVE-2023-46604", description: "OpenWire RCE", cwes: ["CWE-502", "CWE-20"],
      options: [{ version: "3.1", vector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", score: 10, severity: "Critical", source: "nvd@nist.gov", type: "Primary" }],
      from_cache: false, stale: false, fetched_at: "2026-12-21T00:00:00Z",
    });
    answers.set("POST /cves", { ...log4j, id: 2, cve_id: "CVE-2023-46604", cwes: [502] });
    mount("pentester", "/catalog?section=cve");
    fireEvent.click(await screen.findByRole("button", { name: "Add CVE" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("CVE ID"), { target: { value: " cve-2023-46604 " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Fetch from NVD" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Remove CWE-20" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Web" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "API" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save CVE" }));
    await waitFor(() => expect(sent("POST /cves").map((c) => c.body)).toEqual([{ cve_id: "CVE-2023-46604", cwes: [502], asset_types: ["web", "api"] }]));
    expect(sent("GET /nvd/cves/CVE-2023-46604")).toHaveLength(1);
  });
});

describe("tab Vulnerabilities", () => {
  const entry = {
    vulna_id: 9, title: "SQL Injection", severity: "Critical", status: "approved", cwe: "CWE-502", cve_id: null,
    cvss_score: 9.8, cvss_vector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", asset_types: ["web", "api"],
    description: "Deskripsi entri.", impact: "Dampak entri.", remediation_recommendation: "Pakai query berparameter.",
    references: "https://example.test/ref", cves: [log4j],
  };

  it("menampilkan CWE dan CVE di tabel, dan klik baris membuka detailnya", async () => {
    answers.set("GET /catalog-vulnas", [entry]);
    mount("tech_lead", "/catalog");
    const title = await screen.findByText("SQL Injection");
    const tableRow = title.closest("tr")!;
    expect(within(tableRow).getByText("CWE-502")).toBeInTheDocument();
    expect(within(tableRow).getByText("CVE-2021-44228")).toBeInTheDocument();

    fireEvent.click(title);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Deskripsi entri.")).toBeInTheDocument();
    expect(within(dialog).getByText("Dampak entri.")).toBeInTheDocument();
    expect(within(dialog).getByText("Pakai query berparameter.")).toBeInTheDocument();
    expect(await within(dialog).findByText("CWE-502 · Deserialization of Untrusted Data")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "CVE-2021-44228" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("detail menampilkan format teksnya; tabel hanya teksnya", async () => {
    const payload = "<img src=x onerror=alert(1)> **x**";
    answers.set("GET /catalog-vulnas", [{ ...entry, description: payload, impact: "- [b]Data[/b] bocor\n- Akun diambil", remediation_recommendation: "Pakai [code]query[/code] berparameter." }]);
    mount("tech_lead", "/catalog");
    const title = await screen.findByText("SQL Injection");
    expect(within(title.closest("tr")!).getByText("Pakai query berparameter.")).toBeInTheDocument();

    fireEvent.click(title);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Data").tagName).toBe("STRONG");
    expect(within(dialog).getByText("Akun diambil").tagName).toBe("LI");
    expect(within(dialog).getByText("query").tagName).toBe("CODE");
    expect(within(dialog).getByText(payload)).toBeInTheDocument();
    expect(dialog.querySelector("img")).toBeNull();
  });

  it("tanpa hak ubah, detail hanya bisa dibaca", async () => {
    answers.set("GET /catalog-vulnas", [{ ...entry, cves: [], cwe: "" }]);
    mount("pentester", "/catalog");
    const title = await screen.findByText("SQL Injection");
    expect(within(title.closest("tr")!).getByText("No CVE")).toBeInTheDocument();
    fireEvent.click(title);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});
