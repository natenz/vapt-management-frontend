import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createFinding } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { CreateFindingForm } from "./create-finding-form";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/entities/finding")>(),
  createFinding: vi.fn(),
}));

afterEach(() => {
  cleanup();
  useSession.getState().clear();
  vi.clearAllMocks();
});

function renderForm(type: string, attributes?: Record<string, unknown>, catalog: unknown[] = [], library: { cves?: unknown[]; cwes?: unknown[] } = {}) {
  const project: ProjectDetail = {
    project_id: 42, project_name: "Pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    assets: [
      { assets_id: 8, asset_name: "Asset utama", asset_type: type, attributes, domain: "portal.example.test", ip_address: "192.0.2.10", mandays: 5, project_id: 42 },
      { assets_id: 9, asset_name: "API kedua", asset_type: "api", mandays: 5, project_id: 42 },
      { assets_id: 10, asset_name: "Mobile kedua", asset_type: "mobile", attributes: { platform: "ios" }, mandays: 5, project_id: 42 },
      { assets_id: 11, asset_name: "Mobile kosong", asset_type: "mobile", mandays: 5, project_id: 42 },
    ], resources: [], mandays: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["catalog", "approved"], catalog);
  client.setQueryData(["cves"], library.cves ?? []);
  client.setQueryData(["cwes"], library.cwes ?? []);
  render(<QueryClientProvider client={client}><CreateFindingForm project={project} onSuccess={() => undefined} onCancel={() => undefined} /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
}

it.each([
  ["web", "Web App", "IP/DOMAIN"], ["api", "API", "IP/DOMAIN"],
  ["mobile", "Mobile App", "Object Source"], ["network", "Network", "Test Scenario"],
  ["Web App", "Web App", "IP/DOMAIN"], ["Android", "Mobile App", "Object Source"],
  ["desktop", "Unknown type", "Finding title"],
])("menampilkan label dan form sesuai tipe %s", (type, label, field) => {
  renderForm(type);
  expect(screen.getByRole("option", { name: `Asset utama — ${label}` })).toBeInTheDocument();
  expect(screen.getByLabelText(field)).toBeInTheDocument();
});

it.each([["mobile", { platform: "android" }, "Android"], ["mobile", { platform: "ios" }, "iOS"], ["Android", undefined, "Android"], ["iOS", undefined, "iOS"]])(
  "mengisi platform asset %s dan tetap menerima perubahan pentester",
  async (type, attributes, expected) => {
    vi.mocked(createFinding).mockResolvedValue({
      vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5, status: "open", status_note: "",
      finding_code: "P42-H-001", custom_title: "Temuan mobile", severity: "High",
    });
    renderForm(type as string, attributes as Record<string, unknown> | undefined);
    expect(screen.getByLabelText("Platform")).toHaveValue(expected);
    fireEvent.change(screen.getByLabelText("Platform"), { target: { value: "Android 16" } });
    fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Temuan mobile" } });
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "High" } });
    fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
    await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({ platform: "Android 16" })));
  },
);

it("mengganti platform sesuai asset tujuan tanpa membawa platform asset sebelumnya", () => {
  renderForm("mobile", { platform: "android" });
  expect(screen.getByLabelText("Platform")).toHaveValue("Android");
  fireEvent.change(screen.getByLabelText("Platform"), { target: { value: "Android 16" } });
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "9" } });
  expect(screen.getByLabelText("Platform")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "10" } });
  expect(screen.getByLabelText("Platform")).toHaveValue("iOS");
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "11" } });
  expect(screen.getByLabelText("Platform")).toHaveValue("");
});

const entry = (vulna_id: number, title: string, asset_types: string[]) => ({ vulna_id, title, severity: "Low", status: "approved", asset_types });
const CATALOG = [entry(1, "SQL Injection", ["web", "api"]), entry(2, "Penyimpanan tidak aman", ["mobile"]), entry(3, "Pesan error", [])];
const category = () => screen.getByLabelText("Category") as HTMLSelectElement;
const categoryOptions = () => Array.from(category().options).map((o) => o.textContent);

const assetOptions = () => Array.from((screen.getByLabelText("Asset") as HTMLSelectElement).options).map((o) => o.value).filter(Boolean);

it("pentester hanya memilih asset yang ditugaskan kepadanya", () => {
  useSession.setState({ user: sessionUserFor("pentester", 5) });
  renderForm("web");
  expect(assetOptions()).toEqual([]);
});

it("role lain yang dicentang mencatat temuan memilih dari semua asset", () => {
  const lead = sessionUserFor("tech_lead", 5);
  useSession.setState({ user: { ...lead, permissions: lead.permissions!.map((p) => (p.menu_key === "findings" ? { ...p, can_create: true } : p)) } });
  renderForm("web");
  expect(assetOptions()).toEqual(["8", "9", "10", "11"]);
});

it("Category hanya menawarkan entri untuk tipe asset yang dipilih", () => {
  renderForm("web", undefined, CATALOG);
  expect(categoryOptions()).toEqual(["No category", "SQL Injection (Low)", "Pesan error (Low)"]);
  expect(screen.getByText(/Showing: entries for Web and all types\./)).toBeInTheDocument();
});

it("mengganti asset ke tipe lain melepas category yang tidak berlaku", () => {
  renderForm("web", undefined, CATALOG);
  fireEvent.change(category(), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "10" } });
  expect(category().value).toBe("");
  expect(categoryOptions()).toEqual(["No category", "Penyimpanan tidak aman (Low)", "Pesan error (Low)"]);
  fireEvent.change(category(), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "9" } });
  expect(category().value).toBe("3");
});

it("memakai daftar OWASP sesuai tipe asset, dan mengisi CWE serta sarannya dari CVE yang dipilih", async () => {
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  vi.mocked(createFinding).mockResolvedValue({
    vulna_id: 1, project_id: 42, asset_id: 8, pentester_id: 5, status: "open", status_note: "",
    finding_code: "P42-H-001", custom_title: "RCE", severity: "High",
  });
  const cves = [{ id: 1, cve_id: "CVE-2023-46604", severity: "Critical", cvss_score: 10, cwes: [502] }];
  renderForm("web", undefined, [], { cves, cwes: [] });
  expect(screen.getByRole("option", { name: "A05:2025 - Injection" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "9" } });
  expect(screen.getByRole("option", { name: "API1:2023 - Broken Object Level Authorization" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "A05:2025 - Injection" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "10" } });
  expect(screen.queryByLabelText("OWASP Top 10")).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  fireEvent.click(screen.getByLabelText("CVE"));
  fireEvent.click(await screen.findByRole("option", { name: /CVE-2023-46604/ }));
  expect(screen.getByLabelText("CWE")).toHaveValue("CWE-502");
  expect(screen.getByLabelText("OWASP Top 10")).toHaveValue("A08:2025");
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "RCE" } });
  fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "High" } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({
    cve_ids: ["CVE-2023-46604"], cwe: "CWE-502", owasp_category: "A08:2025",
  })));
});
