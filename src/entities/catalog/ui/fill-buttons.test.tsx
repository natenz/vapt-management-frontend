import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CwePicker } from "./cwe-picker";
import { FieldSourceButtons, FillFromCveButton, FillFromCweButton } from "./fill-buttons";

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
    fireEvent.click(screen.getByRole("button", { name: "Fill all from CVE" }));
    await waitFor(() => expect(onFill).toHaveBeenCalledWith({ description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: "https://a" }));
  });

  it("CWE: memakai pustaka CWE", async () => {
    const onFill = vi.fn();
    mount(<FillFromCweButton cwe="CWE-89" onFill={onFill} />);
    fireEvent.click(screen.getByRole("button", { name: "Fill all from CWE" }));
    await waitFor(() => expect(onFill).toHaveBeenCalledWith({ description: "SQL.", impact: "Data.", recommendation: "Parameterize.", references: "https://cwe.mitre.org/data/definitions/89.html" }, "SQL Injection"));
  });

  it("tanpa sumbernya tombol tidak ada, dan gagal ambil ditulis", async () => {
    mount(<><FillFromCveButton cveIds={[]} onFill={vi.fn()} /><FillFromCweButton cwe="" onFill={vi.fn()} /></>);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    cleanup();
    mount(<FillFromCweButton cwe="CWE-1" onFill={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fill all from CWE" }));
    expect(await screen.findByText("CVE not found")).toBeInTheDocument();
  });
});

describe("tombol per kolom", () => {
  it("mengambil teks satu kolom dari sumber yang diklik", async () => {
    const onPick = vi.fn();
    mount(<FieldSourceButtons field="recommendation" label="Recommendation" cveIds={["CVE-2024-3400"]} cwe="CWE-89" onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Recommendation from CVE" }));
    await waitFor(() => expect(onPick).toHaveBeenCalledWith("recommendation", "Upgrade PAN-OS."));
    fireEvent.click(screen.getByRole("button", { name: "Recommendation from CWE" }));
    await waitFor(() => expect(onPick).toHaveBeenCalledWith("recommendation", "Parameterize."));
  });

  it("tanpa sumber tidak ada tombol", () => {
    mount(<FieldSourceButtons field="impact" label="Impact" cveIds={[]} cwe="" onPick={vi.fn()} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("pemilih CWE", () => {
  it("menampung beberapa CWE, dan tiap CWE bisa dilepas", async () => {
    answers.set("/cwes", [
      { cwe_id: 89, name: "SQL Injection", abstraction: "Base", mapping: "allowed", cve_count: 0, catalog_count: 0 },
      { cwe_id: 79, name: "Cross-site Scripting", abstraction: "Base", mapping: "allowed", cve_count: 0, catalog_count: 0 },
    ]);
    const onChange = vi.fn();
    mount(<CwePicker id="cwe" value="CWE-89" onChange={onChange} />);
    expect(await screen.findByText("CWE-89 · SQL Injection")).toBeInTheDocument();
    fireEvent.click(screen.getByPlaceholderText("Add CWE by ID or name"));
    fireEvent.click(await screen.findByRole("option", { name: /CWE-79/ }));
    expect(onChange).toHaveBeenCalledWith("CWE-89, CWE-79");
    fireEvent.click(screen.getByRole("button", { name: "Remove CWE-89" }));
    expect(onChange).toHaveBeenCalledWith("");
    answers.delete("/cwes");
  });
});
