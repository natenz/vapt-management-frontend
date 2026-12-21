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
    expect(await within(dialog).findByRole("link", { name: "CVE-2021-44228" })).toBeInTheDocument();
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
    fireEvent.click(within(dialog).getByRole("button", { name: "Save CVE" }));
    await waitFor(() => expect(sent("POST /cves").map((c) => c.body)).toEqual([{ cve_id: "CVE-2023-46604", cwes: [502] }]));
    expect(sent("GET /nvd/cves/CVE-2023-46604")).toHaveLength(1);
  });
});
