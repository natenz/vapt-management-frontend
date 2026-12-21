import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FillFromCveButton, FillFromCweButton } from "./fill-buttons";

// Server tiruan di tingkat fetch, jadi lapisan API yang asli ikut teruji.
const answers = new Map<string, unknown>([
  ["/cves", [{ id: 7, cve_id: "CVE-2024-3400", severity: "Critical", cvss_score: 10, description: "", cwes: [] }]],
  ["/cves/7/guidance", { cve_id: "CVE-2024-3400", cvss_score: 10, description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: ["https://a"] }],
  ["/cwes/89", { cwe_id: 89, name: "SQL Injection", abstraction: "Base", mapping: "allowed", cve_count: 0, catalog_count: 0, description: "SQL.", impact: "Data.", recommendation: "Parameterize.", cves: [], catalog: [] }],
]);

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string) => {
    const path = new URL(String(input)).pathname.replace(/^\/api\/v1/, "");
    const data = answers.get(path);
    return new Response(JSON.stringify({ success: data !== undefined, message: data === undefined ? "CVE not found" : "ok", data }), { status: data === undefined ? 404 : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mount = (node: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{node}</QueryClientProvider>);

describe("tombol isi dari sumber", () => {
  it("CVE: mengambil panduan tiap CVE terpilih dan menyerahkan teksnya", async () => {
    const onFill = vi.fn();
    mount(<FillFromCveButton cveIds={["CVE-2024-3400"]} onFill={onFill} />);
    fireEvent.click(screen.getByRole("button", { name: "Fill from CVE" }));
    await waitFor(() => expect(onFill).toHaveBeenCalledWith({ description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: "https://a" }));
  });

  it("CWE: memakai pustaka CWE", async () => {
    const onFill = vi.fn();
    mount(<FillFromCweButton cwe="CWE-89" onFill={onFill} />);
    fireEvent.click(screen.getByRole("button", { name: "Fill from CWE" }));
    await waitFor(() => expect(onFill).toHaveBeenCalledWith({ description: "SQL.", impact: "Data.", recommendation: "Parameterize.", references: "https://cwe.mitre.org/data/definitions/89.html" }));
  });

  it("tanpa sumbernya tombol tidak ada, dan gagal ambil ditulis", async () => {
    mount(<><FillFromCveButton cveIds={[]} onFill={vi.fn()} /><FillFromCweButton cwe="" onFill={vi.fn()} /></>);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    cleanup();
    mount(<FillFromCweButton cwe="CWE-1" onFill={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fill from CWE" }));
    expect(await screen.findByText("CVE not found")).toBeInTheDocument();
  });
});
