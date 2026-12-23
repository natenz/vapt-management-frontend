import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { fillRichText, richTextOf } from "@/shared/testing/rich-text";
import { pickOnlyRowAction } from "@/shared/testing/row-actions";
import { FindingsPanel } from "./findings-panel";

// Judul temuan sekaligus pilihan katalog: daftar saran menggantikan dropdown Category.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
const nameBox = () => screen.getByRole("combobox", { name: /^(Vulnerability Name|Finding title)$/ });
const pick = (name: RegExp) => { fireEvent.click(nameBox()); fireEvent.click(within(screen.getByRole("listbox", { name: "From catalog" })).getByRole("option", { name })); };
/** Isi isian apa pun lewat labelnya, termasuk kotak teks berformat. */
const fill = (label: string, value: string) => {
  const control = screen.getByLabelText(label);
  if (control.hasAttribute("contenteditable")) fillRichText(control, value); else fireEvent.change(control, { target: { value } });
};
const linkedName = () => screen.queryByRole("group", { name: "Catalog link" })?.querySelector("[data-slot='catalog-link-name']")?.textContent ?? "No category";

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:photo-test");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

function renderPanel(status: string, role: BuiltInRole = "pentester", assetType = "web", extraAssetType?: string) {
  useSession.setState({ user: sessionUserFor(role, 5) });
  const project: ProjectDetail = {
    project_id: 42,
    project_name: "Portal pengujian",
    client_name: "Telkom",
    total_mandays: 10,
    projected_mandays: 10,
    pm_id: 7,
    status: { status_process_id: 1, status_name: status },
    assets: [
      { assets_id: 8, asset_name: "API pengujian", asset_type: assetType, ip_address: "192.0.2.10", mandays: 10, project_id: 42 },
      ...(extraAssetType ? [{ assets_id: 9, asset_name: "Asset kedua", asset_type: extraAssetType, domain: "portal.example.test", mandays: 5, project_id: 42 }] : []),
    ],
    mandays: [
      { mandays_id: 1, asset_id: 8, pentester_id: 5, allocated_mandays: 10 },
      ...(extraAssetType ? [{ mandays_id: 2, asset_id: 9, pentester_id: 5, allocated_mandays: 5 }] : []),
    ],
    resources: [],
    stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 42], []);
  client.setQueryData(["catalog", "approved"], []);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

describe("Add finding", () => {
  it.each(["Draft", "Scoping", "Assessment", "Analysis", "Initial Report", "Remediasi", "Retesting", "Final Report Drafting", "Final Presentation", "Done"])(
    "pentester bisa membuka form dari panel kosong saat %s",
    (status) => {
      renderPanel(status);
      expect(screen.getByText("No findings recorded yet.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add finding" })).toBeInTheDocument();
    },
  );

  it.each(["project_manager", "technical_writer", "tech_lead"] as const)("%s tidak mendapat tombol pencatatan", (role) => {
    renderPanel("Assessment", role);
    expect(screen.queryByRole("button", { name: "Add finding" })).not.toBeInTheDocument();
  });

  it("super admin tidak mendapat tombol pencatatan: ia hanya mengurus user dan akses", () => {
    renderPanel("Final Report Drafting", "super_admin");
    expect(screen.queryByRole("button", { name: "Add finding" })).not.toBeInTheDocument();
  });
});

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/entities/finding")>(),
  createFinding: vi.fn(),
  updateFinding: vi.fn(),
  uploadEvidence: vi.fn(),
  listFindings: vi.fn().mockResolvedValue([]),
}));

it("membuka modal, menyimpan, lalu menutup modal dan memperbarui daftar findings", async () => {
  const { createFinding } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({} as Awaited<ReturnType<typeof createFinding>>);
  const client = renderPanel("Analysis");
  const invalidate = vi.spyOn(client, "invalidateQueries");
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  const modal = screen.getByRole("dialog", { name: "Add finding" });
  fireEvent.change(within(modal).getByLabelText("Asset"), { target: { value: "8" } });
  fireEvent.change(within(modal).getByLabelText("Vulnerability Name"), { target: { value: "SQL injection" } });
  fireEvent.change(within(modal).getByLabelText("Severity"), { target: { value: "High" } });
  fireEvent.click(within(modal).getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({ asset_id: 8, custom_title: "SQL injection", severity: "High" })));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["findings", 42] });
});

it("Batal menutup modal tanpa menyimpan, fokus kembali ke tombol Add finding", async () => {
  renderPanel("Analysis");
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Add finding" })).toHaveFocus());
  expect(screen.getByText("No findings recorded yet.")).toBeInTheDocument();
});

it("memisahkan category dari judul finding dan mengirim severity serta skor CVSS hasil edit termasuk nol", async () => {
  const { createFinding } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  const client = renderPanel("Analysis");
  client.setQueryData(["catalog", "approved"], [{ vulna_id: 9, title: "XSS catalog", severity: "High", cvss_score: 8.1, status: "approved" }]);
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  pick(/XSS catalog/);
  expect(screen.getByLabelText("Vulnerability Name")).toHaveValue("XSS catalog");
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  expect(await screen.findByText("Enter the finding title")).toBeInTheDocument();
  expect(createFinding).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "XSS pada halaman profil" } });
  fireEvent.click(screen.getByRole("button", { name: "Remove catalog link" }));
  expect(linkedName()).toBe("No category");
  pick(/XSS catalog/);
  expect(screen.getByLabelText("Vulnerability Name")).toHaveValue("XSS pada halaman profil");
  expect(screen.getByLabelText("Severity")).toHaveValue("High");
  expect(screen.getByLabelText("CVSS")).toHaveValue(""); // entri katalog ini hanya punya skor, tanpa vector
  expect(screen.getByLabelText("CVSS score")).toHaveValue("8.1");
  fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "Low" } });
  fireEvent.change(screen.getByLabelText("CVSS score"), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({ catalog_vulna_id: 9, custom_title: "XSS pada halaman profil", severity: "Low", cvss_base_score: 0 })));
  expect(vi.mocked(createFinding).mock.calls[0]![1]).not.toHaveProperty("cvss_score");
});

it.each(["web", "network"])("memilih category mengisi impact, referensi, dan CWE yang masih kosong (asset %s)", (assetType) => {
  const client = renderPanel("Analysis", "pentester", assetType);
  client.setQueryData(["catalog", "approved"], [
    { vulna_id: 9, title: "SSRF", severity: "High", status: "approved", impact: "Dampak katalog", references: "https://example.com", cwe: "CWE-918" },
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  fillRichText(screen.getByLabelText("Impact"), "Tulisan sendiri");
  pick(/SSRF/);
  expect(richTextOf(screen.getByLabelText("Impact"))).toBe("Tulisan sendiri");
  expect(richTextOf(screen.getByLabelText("References"))).toBe("https://example.com");
  expect(screen.getByLabelText("CWE")).toHaveValue("CWE-918");
});

it.each([9, undefined])("menyimpan category saat edit dengan judul tetap terpisah (category awal %s)", async (categoryId) => {
  const { updateFinding } = await import("@/entities/finding");
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
  const client = renderPanel("Analysis");
  client.setQueryData(["catalog", "approved"], [
    { vulna_id: 9, title: "SQL Injection", severity: "High", status: "approved" },
    { vulna_id: 10, title: "Broken Access Control", severity: "High", status: "approved" },
    { vulna_id: 11, title: "Category belum disetujui", severity: "Low", status: "pending" },
  ]);
  client.setQueryData(["findings", 42], [{
    vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5,
    catalog_vulna_id: categoryId, finding_code: "SCP-002", custom_title: "Tentang SQL",
    severity: "High", cvss_score: "8.1 — CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", cvss_version: "3.1", cvss_vector: "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", cvss_base_score: 8.1, endpoint: "api/category", status: "open",
  }]);
  await pickOnlyRowAction("Edit");
  expect(linkedName()).toBe(categoryId ? "SQL Injection (High)" : "No category");
  fireEvent.click(nameBox());
  expect(screen.queryByRole("option", { name: /Category belum disetujui/ })).not.toBeInTheDocument();
  pick(/Broken Access Control/);
  expect(screen.getByLabelText("Vulnerability Name")).toHaveValue("Tentang SQL");
  expect(screen.getByLabelText("CVSS")).toHaveValue("CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N");
  fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(updateFinding).toHaveBeenCalledWith(123, expect.objectContaining({
    catalog_vulna_id: 10, custom_title: "Tentang SQL", finding_code: undefined,
  })));
  // CVSS tidak berubah: tidak ada kunci CVSS yang dikirim, jadi BE tidak menulis ulang apa pun.
  const sent = vi.mocked(updateFinding).mock.calls.at(-1)![1];
  expect(sent).not.toHaveProperty("cvss_vector");
  expect(sent).not.toHaveProperty("cvss_base_score");
  expect(sent).not.toHaveProperty("cvss_score");
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Save$/ })).not.toBeInTheDocument());
});

it("mencatat seluruh detail Network/Infra, status, dan screenshot dengan validasi IP dan alasan penutupan", async () => {
  const { createFinding, uploadEvidence } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  vi.mocked(uploadEvidence).mockResolvedValue({} as Awaited<ReturnType<typeof uploadEvidence>>);
  renderPanel("Analysis", "pentester", "network");
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  expect(screen.getByLabelText("Device Name")).toHaveValue("API pengujian");
  expect(screen.getByLabelText("IP")).toHaveValue("192.0.2.10");
  expect(screen.getByLabelText("Findings Code")).toHaveAttribute("readonly");
  for (const [label, value] of [
    ["Vulnerability Name", "Layanan perangkat tidak aman"],
    ["Device Name", "Router Cabang"], ["Test Scenario", "Uji konfigurasi jaringan"],
    ["Description", "Layanan lama terbuka"], ["Impact", "Akses informasi perangkat"],
    ["Recommendation", "Batasi layanan"], ["References", "https://example.test/advisory"],
    ["CWE", "CWE-200"], ["Pentester Note", "Dikonfirmasi saat pengujian"], ["CVSS", "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"], ["Severity", "High"],
  ]) fill(label!, value!);
  fireEvent.change(screen.getByLabelText("Pentest Status"), { target: { value: "closed_with_note" } });
  fireEvent.change(screen.getByLabelText("IP"), { target: { value: "bukan-ip" } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  expect(await screen.findByText("Enter a valid IPv4 or IPv6 address")).toBeInTheDocument();
  expect(screen.getByText("Enter why the finding is closed with a note")).toBeInTheDocument();
  expect(createFinding).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("IP"), { target: { value: "2001:db8::1" } });
  fireEvent.change(screen.getByLabelText("Reason for closing"), { target: { value: "Risiko diterima klien" } });
  const file = new File(["photo"], "bukti-network.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText("Screenshot / Evidence"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({
    finding_code: undefined, custom_title: "Layanan perangkat tidak aman", device_name: "Router Cabang",
    ip_address: "2001:db8::1", test_scenario: "Uji konfigurasi jaringan", description: "Layanan lama terbuka",
    impact: "Akses informasi perangkat", recommendation: "Batasi layanan", references: "https://example.test/advisory",
    cwe: "CWE-200", pentester_note: "Dikonfirmasi saat pengujian", status: "closed_with_note", status_note: "Risiko diterima klien", cvss_vector: "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N",
  })));
  await waitFor(() => expect(uploadEvidence).toHaveBeenCalledWith(123, file));
});

it("tetap bisa mencatat network di Draft dengan status awal Terbuka", async () => {
  const { createFinding } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  renderPanel("Draft", "pentester", "network");
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Temuan awal" } });
  fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "Low" } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({ status: "open", device_name: "API pengujian" })));
});

it("menyunting detail network tanpa menimpa category atau alasan penutupan", async () => {
  const { updateFinding } = await import("@/entities/finding");
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
  const client = renderPanel("Analysis", "pentester", "network");
  client.setQueryData(["findings", 42], [{
    vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5,
    catalog_vulna_id: 9, finding_code: "NET-001", custom_title: "Perangkat jaringan",
    severity: "High", cvss_score: "8.1", status: "open",
    device_name: "Router", ip_address: "192.0.2.10", description: "Data lama",
  }]);
  await pickOnlyRowAction("Edit");
  expect(richTextOf(screen.getByLabelText("Description"))).toBe("Data lama");
  fillRichText(screen.getByLabelText("Description"), "");
  fillRichText(screen.getByLabelText("Impact"), "Dampak hasil uji ulang");
  fireEvent.change(screen.getByLabelText("Pentest Status"), { target: { value: "closed" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(updateFinding).toHaveBeenCalledWith(123, expect.objectContaining({
    description: "", impact: "Dampak hasil uji ulang", status: "closed", catalog_vulna_id: undefined,
    device_name: "Router", ip_address: "192.0.2.10",
  })));
});

it.each(["pentester", "tech_lead"] as const)("%s tidak dapat mengubah kode meskipun nilai input dimanipulasi", async (role) => {
  const { updateFinding } = await import("@/entities/finding");
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
  const client = renderPanel("Analysis", role);
  client.setQueryData(["findings", 42], [{
    vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5,
    finding_code: "VLN-42-001", custom_title: "Temuan uji", severity: "High", status: "open",
  }]);
  await pickOnlyRowAction("Edit");
  expect(screen.getByLabelText("Finding code")).toHaveAttribute("readonly");
  fireEvent.change(screen.getByLabelText("Finding code"), { target: { value: "MANUAL-001" } });
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Judul diperbarui" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(updateFinding).toHaveBeenCalledWith(123, expect.objectContaining({ finding_code: undefined, custom_title: "Judul diperbarui" })));
});

it("Technical Writer dapat mengganti kode finding", async () => {
  const { updateFinding } = await import("@/entities/finding");
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
  const client = renderPanel("Done", "technical_writer", "network");
  client.setQueryData(["findings", 42], [{
    vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5,
    finding_code: "VLN-42-001", custom_title: "Temuan jaringan", severity: "High", status: "open",
  }]);
  await pickOnlyRowAction("Edit");
  expect(screen.getByLabelText("Findings Code")).not.toHaveAttribute("readonly");
  fireEvent.change(screen.getByLabelText("Findings Code"), { target: { value: "NET-001" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(updateFinding).toHaveBeenCalledWith(123, expect.objectContaining({ finding_code: "NET-001", custom_title: "Temuan jaringan" })));
});

it.each(["mobile", "web", "api"])("menyimpan field lengkap untuk %s dan tidak mengirim detail tipe lain", async (type) => {
  const { createFinding } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  renderPanel("Analysis", "pentester", type);
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  expect(screen.getByLabelText("APP Name")).toHaveValue("API pengujian");
  for (const [label, value] of [
    ["APP Name", "Aplikasi Pelanggan"], ["Endpoint", "/api/session"], ["Platform", type === "mobile" ? "Android" : "REST API"],
    ["Vulnerability Name", "Akses data tanpa otorisasi"], ["Description", "Deskripsi spesifik finding"],
    ["Severity", "High"], ["CVSS", "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"], ["Impact", "Kebocoran data"],
    ["Recommendation", "Tambahkan pemeriksaan akses"], ["References", "https://example.test/advisory"], ["CWE", "CWE-862"],
  ]) fill(label!, value!);
  if (type === "mobile") {
    expect(screen.getByRole("option", { name: "M3: Insecure Authentication/Authorization" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Object Source"), { target: { value: "customer.apk" } });
    fireEvent.change(screen.getByLabelText("Tools"), { target: { value: "Proxy pengujian\nAnalisis statis" } });
    fireEvent.change(screen.getByLabelText("OWASP Mobile Top 10 2024"), { target: { value: "M3" } });
    expect(screen.queryByLabelText("IP/DOMAIN")).not.toBeInTheDocument();
  } else {
    expect(screen.getByLabelText("IP/DOMAIN")).toHaveValue("192.0.2.10");
    fireEvent.change(screen.getByLabelText("IP/DOMAIN"), { target: { value: "api.customer.internal" } });
    expect(screen.queryByLabelText("Object Source")).not.toBeInTheDocument();
  }
  expect(screen.getByLabelText("Screenshot / Evidence")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({
    app_name: "Aplikasi Pelanggan", endpoint: "/api/session", platform: type === "mobile" ? "Android" : "REST API",
    custom_title: "Akses data tanpa otorisasi", description: "Deskripsi spesifik finding", status: "open",
    severity: "High", cvss_vector: "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", impact: "Kebocoran data", recommendation: "Tambahkan pemeriksaan akses",
    references: "https://example.test/advisory", cwe: "CWE-862", finding_code: undefined,
    ...(type === "mobile" ? { object_source: "customer.apk", tools: "Proxy pengujian\nAnalisis statis", owasp_mobile_2024: "M3" } : { ip_domain: "api.customer.internal" }),
  })));
  const sent = vi.mocked(createFinding).mock.calls[0]![1];
  expect(sent).not.toHaveProperty("device_name");
  if (type !== "mobile") expect(sent).not.toHaveProperty("object_source");
});

it("mengganti asset mobile ke web tanpa membawa field khusus mobile", async () => {
  const { createFinding } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  renderPanel("Analysis", "pentester", "mobile", "web");
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Object Source"), { target: { value: "lama.apk" } });
  fireEvent.change(screen.getByLabelText("OWASP Mobile Top 10 2024"), { target: { value: "M9" } });
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "9" } });
  expect(screen.queryByLabelText("Object Source")).not.toBeInTheDocument();
  expect(screen.getByLabelText("APP Name")).toHaveValue("Asset kedua");
  expect(screen.getByLabelText("IP/DOMAIN")).toHaveValue("portal.example.test");
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Temuan web" } });
  fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "Low" } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  await waitFor(() => expect(createFinding).toHaveBeenCalled());
  expect(vi.mocked(createFinding).mock.calls[0]![1]).not.toHaveProperty("owasp_mobile_2024");
});

it.each(["mobile", "web", "api"])("mengedit metadata %s dan bisa mengosongkan field opsional", async (type) => {
  const { updateFinding } = await import("@/entities/finding");
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
  const client = renderPanel("Analysis", "pentester", type);
  client.setQueryData(["findings", 42], [{
    vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5, status: "open", finding_code: "VLN-42-001",
    custom_title: "Temuan aplikasi", severity: "High", app_name: "Aplikasi tersimpan", platform: "Platform lama",
    description: "Deskripsi lama", object_source: "lama.apk", tools: "Tool lama", owasp_mobile_2024: "M3",
    ip_domain: "lama.example.test", cvss_score: "8.1 — CVSS:3.1/AV:N/AC:L", cvss_base_score: 8.1,
  }]);
  await pickOnlyRowAction("Edit");
  expect(screen.getByLabelText("APP Name")).toHaveValue("Aplikasi tersimpan");
  fillRichText(screen.getByLabelText("Description"), "");
  fireEvent.change(screen.getByLabelText("CVSS score"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Platform"), { target: { value: "Platform baru" } });
  if (type === "mobile") {
    expect(screen.getByLabelText("OWASP Mobile Top 10 2024")).toHaveValue("M3");
    fireEvent.change(screen.getByLabelText("OWASP Mobile Top 10 2024"), { target: { value: "" } });
  }
  fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(updateFinding).toHaveBeenCalledWith(123, expect.objectContaining({
    app_name: "Aplikasi tersimpan", platform: "Platform baru", description: "", finding_code: undefined, cvss_vector: "",
    ...(type === "mobile" ? { owasp_mobile_2024: "" } : { ip_domain: "lama.example.test" }),
  })));
});

it("mengunggah foto dan retry kegagalan tanpa membuat findings ganda", async () => {
  const { createFinding, uploadEvidence } = await import("@/entities/finding");
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  vi.mocked(uploadEvidence).mockRejectedValueOnce(new Error("Unggah gagal")).mockResolvedValueOnce({} as Awaited<ReturnType<typeof uploadEvidence>>);
  renderPanel("Analysis");
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "SQL injection" } });
  fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "High" } });
  const file = new File(["photo"], "bukti.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText("Screenshot / Evidence"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
  expect(await screen.findByText("Unggah gagal")).toBeInTheDocument();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry upload" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(createFinding).toHaveBeenCalledTimes(1);
  expect(uploadEvidence).toHaveBeenCalledTimes(2);
  expect(uploadEvidence).toHaveBeenLastCalledWith(123, file);
});
