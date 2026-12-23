import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { createFinding, uploadEvidence } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { fillRichText, richTextOf } from "@/shared/testing/rich-text";
import { CreateFindingForm } from "./create-finding-form";

// Judul temuan sekaligus pilihan katalog: daftar saran menggantikan dropdown Category.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
const nameBox = () => screen.getByRole("combobox", { name: /^(Vulnerability Name|Finding title)$/ });
const pick = (name: RegExp) => { fireEvent.click(nameBox()); fireEvent.click(within(screen.getByRole("listbox", { name: "From catalog" })).getByRole("option", { name })); };
const linkedName = () => screen.queryByRole("group", { name: "Catalog link" })?.querySelector("[data-slot='catalog-link-name']")?.textContent ?? "No category";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/entities/finding")>(),
  createFinding: vi.fn(),
  uploadEvidence: vi.fn(),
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
const categoryOptions = () => {
  fireEvent.click(nameBox());
  return within(screen.getByRole("listbox", { name: "From catalog" })).getAllByRole("option").map((o) => o.textContent);
};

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

it("saran katalog hanya menawarkan entri untuk tipe asset yang dipilih", () => {
  renderForm("web", undefined, CATALOG);
  expect(categoryOptions()).toEqual(["SQL InjectionLow", "Pesan errorLow"]);
  expect(screen.getByText(/Showing: entries for Web and all types\./)).toBeInTheDocument();
});

it("mengganti asset ke tipe lain melepas kaitan katalog yang tidak berlaku", () => {
  renderForm("web", undefined, CATALOG);
  pick(/SQL Injection/);
  expect(linkedName()).toBe("SQL Injection (Low)");
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "10" } });
  expect(linkedName()).toBe("No category");
  expect(categoryOptions()).toEqual(["Penyimpanan tidak amanLow", "Pesan errorLow"]);
  pick(/Pesan error/);
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "9" } });
  expect(linkedName()).toBe("Pesan error (Low)");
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

it("hanya menawarkan CVE yang berlaku untuk tipe asset, dan melepas pilihan yang tidak berlaku saat asset diganti", async () => {
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  const cves = [
    { id: 1, cve_id: "CVE-2021-44228", cwes: [], asset_types: ["web"] },
    { id: 2, cve_id: "CVE-2019-11510", cwes: [], asset_types: ["network"] },
  ];
  renderForm("web", undefined, [], { cves, cwes: [] });
  fireEvent.click(screen.getByLabelText("CVE"));
  expect(screen.queryByRole("option", { name: /CVE-2019-11510/ })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("option", { name: /CVE-2021-44228/ }));
  expect(screen.getByRole("button", { name: "Remove CVE-2021-44228" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "10" } });
  expect(screen.queryByRole("button", { name: "Remove CVE-2021-44228" })).not.toBeInTheDocument();
});

it("Fill from CWE mengisi kolom teks dari pustaka, tanpa menimpa yang diketik sendiri", async () => {
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  const detail = { cwe_id: 502, name: "Deserialization", abstraction: "Base", mapping: "allowed", cve_count: 0, catalog_count: 0, description: "Untrusted data is deserialized.", impact: "Code runs.", recommendation: "Do not deserialize untrusted data.", cves: [], catalog: [] };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, message: "ok", data: detail }), { status: 200, headers: { "Content-Type": "application/json" } })));
  renderForm("web", undefined, [], { cves: [{ id: 1, cve_id: "CVE-2023-46604", severity: "Critical", cvss_score: 10, cwes: [502] }], cwes: [] });
  expect(screen.queryByRole("button", { name: /^Fill all from/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("CVE"));
  fireEvent.click(await screen.findByRole("option", { name: /CVE-2023-46604/ }));
  expect(screen.getByRole("button", { name: "Fill all from CVE" })).toBeInTheDocument();
  fillRichText(screen.getByLabelText("Impact"), "Ketikan saya.");
  fireEvent.click(screen.getByRole("button", { name: "Fill all from CWE" }));
  await waitFor(() => expect(richTextOf(screen.getByLabelText("Description"))).toBe("Untrusted data is deserialized."));
  expect(richTextOf(screen.getByLabelText("Recommendation"))).toBe("Do not deserialize untrusted data.");
  expect(richTextOf(screen.getByLabelText("References"))).toBe("https://cwe.mitre.org/data/definitions/502.html");
  expect(richTextOf(screen.getByLabelText("Impact"))).toBe("Ketikan saya.");
  // Tombol di kolomnya menambahkan di bawah ketikan sendiri.
  fireEvent.click(screen.getByRole("button", { name: "Impact from CWE" }));
  await waitFor(() => expect(richTextOf(screen.getByLabelText("Impact"))).toBe("Ketikan saya.\n\nCode runs."));
  vi.unstubAllGlobals();
});


const BOXES = ["Description", "Impact", "Recommendation", "References"];
const saveButton = () => screen.getByRole("button", { name: "Save finding" });
const fillRequired = () => {
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Temuan" } });
  fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "High" } });
};
const recorded = { vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5, status: "open", status_note: "", finding_code: "P42-H-001", custom_title: "Temuan", severity: "High" } as const;

it.each(["web", "network"])("satu toolbar memformat kotak yang sedang dipakai, dan formatnya ikut tersimpan (asset %s)", async (type) => {
  vi.mocked(createFinding).mockResolvedValue(recorded);
  renderForm(type);
  const user = userEvent.setup();
  fillRequired();
  const toolbar = within(screen.getByRole("toolbar", { name: "Text formatting" }));
  await user.click(screen.getByLabelText("Impact"));
  await user.click(toolbar.getByRole("button", { name: "Bold" }));
  await user.keyboard("Penting");
  await user.click(screen.getByLabelText("Recommendation"));
  await user.click(toolbar.getByRole("button", { name: "Bulleted list" }));
  await user.keyboard("satu{Enter}dua");
  await user.click(saveButton());
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({ impact: "[b]Penting[/b]", recommendation: "- satu\n- dua", description: "" })));
});

it("kotak yang isinya hanya spasi berformat dianggap kosong saat memilih dari katalog", async () => {
  renderForm("web", undefined, [{ ...entry(1, "SQL Injection", ["web"]), impact: "Dampak katalog" }]);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Impact"));
  await user.click(within(screen.getByRole("toolbar", { name: "Text formatting" })).getByRole("button", { name: "Bold" }));
  await user.keyboard(" ");
  pick(/SQL Injection/);
  expect(richTextOf(screen.getByLabelText("Impact"))).toBe("Dampak katalog");
});

it("isian lain tetap teks polos", () => {
  renderForm("network");
  for (const label of BOXES) expect(screen.getByLabelText(label)).toHaveAttribute("contenteditable", "true");
  for (const label of ["Test Scenario", "Pentester Note"]) expect(screen.getByLabelText(label)).toBeInstanceOf(HTMLTextAreaElement);
});

it("kotak teks terkunci selama menyimpan, dan tetap terkunci saat tinggal mengulang unggahan", async () => {
  let finish: (saved: typeof recorded) => void = () => {};
  vi.mocked(createFinding).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  vi.mocked(uploadEvidence).mockRejectedValue(new Error("Unggah gagal"));
  renderForm("web");
  fillRequired();
  fireEvent.change(screen.getByLabelText("Screenshot / Evidence"), { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
  const locked = () => { for (const label of BOXES) expect(screen.getByLabelText(label)).toHaveAttribute("contenteditable", "false"); };
  fireEvent.click(saveButton());
  await waitFor(locked);
  finish(recorded);
  expect(await screen.findByRole("button", { name: "Retry upload" })).toBeInTheDocument();
  locked();
});

it("teks yang kepanjangan tidak dikirim: pesannya tampil dan kotaknya difokuskan", async () => {
  renderForm("web");
  fillRequired();
  fillRichText(screen.getByLabelText("References"), "x".repeat(10_001));
  fireEvent.click(saveButton());
  await waitFor(() => expect(screen.getByLabelText("References")).toHaveAttribute("aria-invalid", "true"));
  expect(screen.getByLabelText("References")).toHaveAccessibleDescription(/10,?000/);
  expect(screen.getByLabelText("References")).toHaveFocus();
  expect(createFinding).not.toHaveBeenCalled();
});
