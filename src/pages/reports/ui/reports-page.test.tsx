import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, Outlet, RouterProvider, useLocation } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "@/entities/finding";
import type { ReportFormData, ReportPart } from "@/entities/report";
import { useSession } from "@/entities/session";
import { ApiError } from "@/shared/api";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { ReportPage, ReportsIndexPage } from "./reports-page";

const report = vi.hoisted(() => ({
  getReportForm: vi.fn(), saveReportForm: vi.fn(), listReportParts: vi.fn(), saveReportText: vi.fn(),
  saveReportStatus: vi.fn(), getReportPdf: vi.fn(), downloadReportDocx: vi.fn(),
}));
const findingApi = vi.hoisted(() => ({
  listFindings: vi.fn(), getFinding: vi.fn(), updateFinding: vi.fn(), arrangeEvidence: vi.fn(),
  uploadEvidence: vi.fn(), deleteEvidence: vi.fn(), getEvidencePhoto: vi.fn(),
}));
const projectApi = vi.hoisted(() => ({ listAllProjects: vi.fn(), getProject: vi.fn() }));

vi.mock("docx-preview", () => ({
  renderAsync: async (_file: Blob, container: HTMLElement) => {
    const page = (content: string) => `<section class="docx"><header>Kop</header><article>${content}</article></section>`;
    container.innerHTML = page("<p></p>") + page('<p>Isi DOCX</p><a href="https://luar.test">luar</a>') + page('<img alt="" src="data:,">');
  },
}));
vi.mock("../model/pdf", async (load) => ({
  ...(await load<object>()),
  openPdf: async () => ({ pages: [{ width: 600, height: 800, render: async () => {} }], close: () => {} }),
}));
vi.mock("@/entities/report", async (load) => ({ ...(await load<object>()), ...report }));
vi.mock("@/entities/finding", async (load) => ({ ...(await load<object>()), ...findingApi }));
vi.mock("@/entities/project", async (load) => ({ ...(await load<object>()), ...projectApi }));
vi.mock("@/entities/catalog", async (load) => ({ ...(await load<object>()), listCatalog: async () => [], listCves: async () => [], listCwes: async () => [] }));

const ASSETS = [
  { assets_id: 6, asset_name: "Storefront", asset_type: "web" },
  { assets_id: 7, asset_name: "Checkout API", asset_type: "api" },
];
const formFor = (id: number, name: string): ReportFormData => ({
  form: {
    report_type: "Initial Report", version: "1.0", report_date: "2026-11-20",
    writer_name: "Tia Penulis", consultants: ["", ""], pm_name: "Budi Manajer",
    history: [{ date: "2026-11-20", version: "1.0", description: "Dokumen Initial Report" }],
    include_screenshots: true, include_closed: true, watermark: true, revision: 1,
  },
  project: { project_id: id, project_name: name, client_name: "PT Klien" },
  assets: id === 6 ? [] : ASSETS,
});
const textPart = (part: string, text = `Teks ${part}`): ReportPart => ({ part, text, template_text: `Teks ${part}`, status: "in_progress", revision: 0 });
const PARTS: ReportPart[] = [
  { part: "details", text: null, template_text: null, status: "finished", revision: 0 },
  ...["confidentiality", "statement", "introduction", "project_summary", "objective", "method_summary", "findings_summary", "planning", "reconnaissance", "scanning", "assessment", "exploitation", "reporting"].map((p) => textPart(p)),
  { part: "finding:9", text: null, template_text: null, status: "needs_improvement", revision: 0 },
];
const finding = (over: Partial<Finding> = {}): Finding => ({
  vulna_id: 9, project_id: 4, asset_id: 6, pentester_id: 1, custom_title: "SQL Injection", finding_code: "ABC-H-001",
  severity: "High", status: "open", status_note: "", description: "Uraian lama", updated_at: "2026-12-22T09:00:00Z",
  asset: { assets_id: 6, asset_name: "Storefront", asset_type: "web" } as Finding["asset"], evidences: [], ...over,
});
const SECOND = finding({ vulna_id: 10, asset_id: 7, custom_title: "IDOR", finding_code: "ABC-C-001", severity: "Critical", status: "closed", asset: { assets_id: 7, asset_name: "Checkout API", asset_type: "api" } as Finding["asset"] });

const project = (project_id: number, project_name: string, status_name: string) => ({
  project_id, project_name, client_name: "PT Klien", status: { status_process_id: 1, status_name },
});

const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
const docx = new Blob(["docx"]);

function Shell() {
  const { pathname, search } = useLocation();
  return <><output data-testid="url">{pathname + search}</output><Link to="/lain">Halaman lain</Link><Outlet /></>;
}

function open(path: string, role: BuiltInRole = "technical_writer", off?: { menu: string; right: "can_read" | "can_print" }) {
  const user = sessionUserFor(role, 1);
  useSession.setState({ token: "token", user: off ? withoutRights(user, off.menu, off.right) : user });
  const router = createMemoryRouter([{
    element: <Shell />,
    children: [
      { path: "/reports", element: <ReportsIndexPage /> },
      { path: "/projects/:projectId/report", element: <ReportPage /> },
      { path: "/lain", element: <p>Isi halaman lain</p> },
    ],
  }], { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const outlineReady = () => screen.findByRole("navigation", { name: "Report contents" });
const openTab = async (query = "", role?: BuiltInRole) => {
  const user = open(`/projects/4/report${query}`, role);
  await outlineReady();
  return user;
};
const outline = () => within(screen.getByRole("navigation", { name: "Report contents" }));
const editor = () => within(screen.getByRole("region", { name: "Editor" }));
/** Baris riwayat dokumen juga punya isian Version. */
const version = () => within(screen.getByRole("region", { name: "Cover" })).getByLabelText("Version");
const saved = () => waitFor(() => expect(editor().getByText("All changes saved")).toBeInTheDocument(), { timeout: 4000 });
/** Menunggu simpan otomatis: mock-nya terpanggil. */
const called = (mock: ReturnType<typeof vi.fn>, times = 1) => waitFor(() => expect(mock).toHaveBeenCalledTimes(times), { timeout: 4000 });
const lastQuery = (mock: ReturnType<typeof vi.fn>) => { const { signal: _, ...rest } = mock.mock.lastCall![1]; return rest; };

// jsdom tidak punya API ini; Select dan preview memakainya.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture ??= () => false;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  URL.createObjectURL = vi.fn(() => "blob:report");
  URL.revokeObjectURL = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
  report.getReportForm.mockImplementation(async (id: number) => formFor(id, id === 4 ? "VAPT E-Commerce" : "Proyek Lain"));
  report.saveReportForm.mockImplementation(async (id: number, form: ReportFormData["form"]) => ({ ...formFor(id, "VAPT E-Commerce"), form: { ...form, revision: form.revision + 1 } }));
  report.listReportParts.mockResolvedValue(PARTS);
  report.saveReportText.mockImplementation(async (_: number, part: string, text: string, revision: number) => ({ ...textPart(part), text, revision: revision + 1 }));
  report.saveReportStatus.mockImplementation(async (_: number, part: string, status: ReportPart["status"]) => ({ ...PARTS.find((p) => p.part === part)!, status }));
  report.getReportPdf.mockReset().mockResolvedValue(pdf);
  report.downloadReportDocx.mockResolvedValue(docx);
  findingApi.listFindings.mockResolvedValue([finding(), SECOND]);
  findingApi.getFinding.mockResolvedValue(finding());
  findingApi.updateFinding.mockReset().mockImplementation(async (_: number, body: Partial<Finding>) => finding({ ...body, updated_at: "2026-12-22T09:05:00Z" }));
  findingApi.arrangeEvidence.mockResolvedValue([]);
  findingApi.getEvidencePhoto.mockResolvedValue(new Blob(["png"]));
  projectApi.getProject.mockResolvedValue(project(4, "VAPT E-Commerce", "Initial Report"));
  projectApi.listAllProjects.mockResolvedValue({
    data: [project(7, "Proyek Draft", "Draft"), project(4, "VAPT E-Commerce", "Initial Report"), project(6, "Proyek Lain", "Done")],
  });
});

describe("daftar isi", () => {
  it("memuat semua bagian dan temuan, dan membuka Report details", async () => {
    await openTab();
    expect(screen.getByRole("heading", { level: 2, name: "Report" })).toBeInTheDocument();
    expect(outline().getByRole("button", { name: /Report details/ })).toHaveAttribute("aria-current", "true");
    expect(outline().getByText("1 of 15 parts finished")).toBeInTheDocument();
    expect(outline().getByRole("button", { name: /High\s*SQL Injection\s*ABC-H-001/ })).toBeInTheDocument();
    // Metode kerja dilipat sampai dibuka.
    expect(outline().queryByRole("button", { name: /Reconnaissance/ })).not.toBeInTheDocument();
  });

  it("memilih bagian membuka isiannya, tercatat di alamat, dan preview ikut pindah", async () => {
    const user = await openTab();
    await user.click(outline().getByRole("button", { name: /Work method/ }));
    await user.click(outline().getByRole("button", { name: /Reconnaissance/ }));
    expect(await editor().findByLabelText("Text")).toHaveValue("Teks reconnaissance");
    expect(screen.getByTestId("url")).toHaveTextContent("/projects/4/report?part=reconnaissance");
    await waitFor(() => expect(lastQuery(report.getReportPdf)).toEqual({ assetId: undefined, part: "reconnaissance" }));
  });

  it("mencari temuan lewat kodenya", async () => {
    const user = await openTab();
    await user.type(outline().getByRole("searchbox", { name: "Search parts and findings" }), "abc-c");
    expect(outline().getAllByRole("listitem")).toHaveLength(1);
    expect(outline().getByRole("button", { name: /IDOR/ })).toBeInTheDocument();
  });

  it("report satu asset: temuan asset lain hilang, preview hanya asset itu", async () => {
    const user = await openTab("?part=finding:9");
    expect(await editor().findByLabelText("Vulnerability Name")).toHaveValue("SQL Injection");
    await user.click(outline().getByRole("combobox", { name: "Report for" }));
    await user.click(screen.getByRole("option", { name: "Checkout API (API)" }));
    await waitFor(() => expect(outline().queryByRole("button", { name: /SQL Injection/ })).not.toBeInTheDocument());
    // Temuan yang sedang dibuka bukan milik asset itu, jadi kembali ke bagian pertama.
    expect(editor().getByRole("heading", { name: "Report details" })).toBeInTheDocument();
    await waitFor(() => expect(lastQuery(report.getReportPdf)).toEqual({ assetId: 7, part: "details" }));
  });

  it("temuan tertutup ditandai tidak ikut report saat pilihannya dimatikan", async () => {
    const user = await openTab();
    expect(outline().queryByText("Closed, not in the report")).not.toBeInTheDocument();
    await user.click(editor().getByRole("checkbox", { name: "Closed findings" }));
    await called(report.saveReportForm);
    expect(await outline().findByText("Closed, not in the report")).toBeInTheDocument();
  });

  it("temuan tidak bisa dimuat: bagian lain tetap bisa dikerjakan", async () => {
    findingApi.listFindings.mockRejectedValue(new ApiError("forbidden", 403));
    await openTab();
    expect(outline().getByText("Could not load the findings: forbidden")).toBeInTheDocument();
    expect(version()).toBeInTheDocument();
  });
});

describe("report details", () => {
  it("menyimpan sendiri sesudah berhenti mengetik, lalu preview dibuat ulang", async () => {
    const user = await openTab();
    expect(editor().getByLabelText("Technical Writer")).toHaveValue("Tia Penulis");
    await called(report.getReportPdf);
    await user.type(editor().getByRole("textbox", { name: "Consultant 1" }), "Rina");
    expect(editor().getByText("Saving…")).toBeInTheDocument();
    await called(report.saveReportForm);
    expect(report.saveReportForm).toHaveBeenCalledWith(4, { ...formFor(4, "").form, consultants: ["Rina", ""] });
    await saved();
    await called(report.getReportPdf, 2);
    // Isinya berubah, jadi yang sudah Finished dibuka lagi.
    expect(outline().getByText("0 of 15 parts finished")).toBeInTheDocument();
  });

  it("menambah dan menghapus konsultan dan baris riwayat", async () => {
    const user = await openTab();
    await user.click(editor().getByRole("button", { name: "Remove consultant 2" }));
    await user.click(editor().getByRole("button", { name: "Add consultant" }));
    await user.click(editor().getByRole("button", { name: "Add consultant" }));
    await user.type(editor().getByRole("textbox", { name: "Consultant 3" }), "Dodi");
    await user.click(editor().getByRole("button", { name: "Add row" }));
    const row = within(editor().getByRole("group", { name: "History row 2" }));
    await user.type(row.getByLabelText("Description"), "Revisi");
    await called(report.saveReportForm);
    await saved();
    expect(report.saveReportForm.mock.lastCall![1]).toMatchObject({
      consultants: ["", "", "Dodi"],
      history: [{ description: "Dokumen Initial Report" }, { date: "2026-11-20", version: "1.0", description: "Revisi" }],
    });
  });

  it("isian wajib kosong: disebut, tidak dikirim, dan pindah bagian ditanya dulu", async () => {
    const user = await openTab();
    await user.clear(version());
    expect(editor().getByText("Not saved: Version is required")).toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Leave without saving?" }));
    expect(dialog.getByText(/Version is required/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Stay" }));
    expect(version()).toHaveValue("");
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    await user.click(await screen.findByRole("button", { name: "Leave without saving" }));
    expect(await editor().findByLabelText("Text")).toHaveValue("Teks statement");
    expect(report.saveReportForm).not.toHaveBeenCalled();
  });

  it("Leave without saving di bagian yang sama: isian kembali seperti tersimpan, dan ketikan berikutnya tersimpan", async () => {
    const user = await openTab();
    await user.clear(version());
    await user.click(outline().getByRole("combobox", { name: "Report for" }));
    await user.click(screen.getByRole("option", { name: "Checkout API (API)" }));
    const box = await screen.findByRole("dialog", { name: "Leave without saving?" });
    const dialog = within(box);
    // Enter yang terlanjur ditekan tidak membuang ketikan.
    expect(box).toHaveFocus();
    await user.click(dialog.getByRole("button", { name: "Leave without saving" }));
    await waitFor(() => expect(version()).toHaveValue("1.0"));
    await user.type(editor().getByLabelText("Project Manager"), "!");
    await called(report.saveReportForm);
    expect(report.saveReportForm.mock.lastCall![1]).toMatchObject({ version: "1.0", pm_name: "Budi Manajer!" });
    await saved();
  });

  it("gagal menyimpan: sebabnya tampil dan bisa dicoba lagi", async () => {
    report.saveReportForm.mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0));
    const user = await openTab();
    await user.type(editor().getByLabelText("Project Manager"), "!");
    await waitFor(() => expect(editor().getByText("Not saved: Cannot reach the server.")).toBeInTheDocument(), { timeout: 4000 });
    await user.click(editor().getByRole("button", { name: "Try again" }));
    await saved();
    expect(editor().getByLabelText("Project Manager")).toHaveValue("Budi Manajer!");
  });
});

describe("teks template", () => {
  it("pindah halaman menyimpan ketikan terakhir dulu", async () => {
    const user = await openTab("?part=statement");
    await user.type(await editor().findByLabelText("Text"), " baru");
    await user.click(screen.getByRole("link", { name: "Halaman lain" }));
    expect(await screen.findByText("Isi halaman lain")).toBeInTheDocument();
    expect(report.saveReportText.mock.calls).toEqual([[4, "statement", "Teks statement baru", 0]]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Use template text mengembalikan teks bawaan", async () => {
    report.listReportParts.mockResolvedValue(PARTS.map((p) => (p.part === "statement" ? { ...p, text: "Tulisan sendiri" } : p)));
    const user = await openTab("?part=statement");
    expect(await editor().findByLabelText("Text")).toHaveValue("Tulisan sendiri");
    await user.click(editor().getByRole("button", { name: "Use template text" }));
    await called(report.saveReportText);
    expect(report.saveReportText).toHaveBeenCalledWith(4, "statement", "Teks statement", 0);
    expect(editor().getByRole("button", { name: "Use template text" })).toBeDisabled();
  });

  it("Project summary punya teks pembuka dan tujuan", async () => {
    const user = await openTab("?part=project_summary");
    await user.type(await editor().findByLabelText("Objective"), "!");
    await called(report.saveReportText);
    expect(report.saveReportText).toHaveBeenCalledWith(4, "objective", "Teks objective!", 0);
    expect(editor().getByLabelText("Opening text")).toHaveValue("Teks project_summary");
  });
});

describe("status bagian", () => {
  const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(editor().getByRole("combobox", { name: "Status of this part" }));
    await user.click(screen.getByRole("option", { name }));
  };

  it("menandai selesai menyimpan ketikan dulu, supaya statusnya tidak dibuka lagi", async () => {
    const user = await openTab("?part=statement");
    await user.type(await editor().findByLabelText("Text"), "!");
    await choose(user, "Finished");
    await called(report.saveReportStatus);
    expect(report.saveReportStatus).toHaveBeenCalledWith(4, "statement", "finished");
    expect(report.saveReportText.mock.invocationCallOrder[0]!).toBeLessThan(report.saveReportStatus.mock.invocationCallOrder[0]!);
    expect(await outline().findByText("2 of 15 parts finished")).toBeInTheDocument();
  });

  it("status gagal diganti: pesannya tidak ikut ke bagian lain", async () => {
    report.saveReportStatus.mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0));
    const user = await openTab("?part=statement");
    await editor().findByLabelText("Text");
    await choose(user, "Finished");
    expect(await editor().findByText("The status was not changed: Cannot reach the server.")).toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /Confidentiality/ }));
    await waitFor(() => expect(editor().queryByText(/The status was not changed/)).not.toBeInTheDocument());
  });

  it("status saja tidak membuat preview ulang", async () => {
    const user = await openTab("?part=statement");
    await called(report.getReportPdf);
    await choose(user, "Ready for review");
    await waitFor(() => expect(outline().getByRole("button", { name: /Statement/ })).toContainElement(outline().getByRole("img", { name: "Ready for review" })));
    expect(report.getReportPdf).toHaveBeenCalledTimes(1);
  });
});

describe("temuan", () => {
  it("menyunting temuan aslinya, dan daftar isi ikut berganti", async () => {
    const user = await openTab("?part=finding:9");
    const title = await editor().findByLabelText("Vulnerability Name");
    await user.type(title, " di login");
    await called(findingApi.updateFinding);
    expect(findingApi.updateFinding).toHaveBeenCalledWith(9, { custom_title: "SQL Injection di login", updated_at: "2026-12-22T09:00:00Z" });
    expect(await outline().findByRole("button", { name: /SQL Injection di login/ })).toBeInTheDocument();
    await saved();
  });

  it("judul kosong: pesannya di isiannya dan di status simpan", async () => {
    const user = await openTab("?part=finding:9");
    await user.clear(await editor().findByLabelText("Vulnerability Name"));
    expect(await editor().findByText("Title is required")).toBeInTheDocument();
    expect(editor().getByText("Not saved: Title is required")).toBeInTheDocument();
    expect(findingApi.updateFinding).not.toHaveBeenCalled();
    await user.type(editor().getByLabelText("Vulnerability Name"), "Baru");
    await waitFor(() => expect(editor().queryByText("Title is required")).not.toBeInTheDocument());
    await saved();
  });

  it("diubah orang lain di saat yang sama: kedua teks ditampilkan, tidak ada yang tertimpa", async () => {
    const theirs = finding({ description: "Punya pentester", impact: "Dampak baru", updated_at: "2026-12-22T09:03:00Z" });
    findingApi.updateFinding.mockRejectedValueOnce(new ApiError("Someone else changed this finding", 409));
    findingApi.getFinding.mockResolvedValue(theirs);
    const user = await openTab("?part=finding:9");
    await user.type(await editor().findByLabelText("Description"), " ditambah");
    const box = within(await editor().findByRole("region", { name: "Description" }, { timeout: 4000 }));
    expect(box.getByText("Uraian lama ditambah")).toBeInTheDocument();
    expect(box.getByText("Punya pentester")).toBeInTheDocument();
    expect(editor().getByText("Not saved: choose which text to keep")).toBeInTheDocument();
    // Isian lain yang ia ubah langsung masuk.
    expect(editor().getByLabelText("Impact")).toHaveValue("Dampak baru");
    await user.click(box.getByRole("button", { name: "Use theirs" }));
    expect(editor().getByLabelText("Description")).toHaveValue("Punya pentester");
    await saved();
    expect(findingApi.updateFinding).toHaveBeenCalledTimes(1);
  });

  it("tanpa hak ubah temuan: hanya bisa dibaca", async () => {
    await openTab("?part=finding:9", "project_manager");
    expect(await editor().findByText("You can read this finding, but not edit it.")).toBeInTheDocument();
    expect(editor().queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("keterangan dan urutan foto tersimpan sendiri", async () => {
    const photo = (evidence_id: number, caption: string) => ({ evidence_id, file_name: `${evidence_id}.png`, s3_bucket: "local", s3_key: String(evidence_id), caption });
    let stored = finding({ evidences: [photo(1, "Satu"), photo(2, "")] });
    findingApi.listFindings.mockResolvedValue([stored]);
    findingApi.getFinding.mockImplementation(async () => stored);
    findingApi.arrangeEvidence.mockImplementation(async (_: number, sent: { evidence_id: number; caption: string }[]) => {
      stored = { ...stored, evidences: sent.map((s) => photo(s.evidence_id, s.caption)) };
    });
    findingApi.updateFinding.mockImplementation(async (_: number, body: Partial<Finding>) => (stored = { ...stored, ...body, updated_at: "2026-12-22T09:05:00Z" }));
    const user = await openTab("?part=finding:9");
    const second = within(await editor().findByRole("listitem", { name: "Screenshot 2" }));
    await user.type(second.getByLabelText("Caption"), "Dua");
    await user.click(second.getByRole("button", { name: "Move screenshot 2 up" }));
    await called(findingApi.arrangeEvidence);
    expect(findingApi.arrangeEvidence).toHaveBeenCalledWith(9, [{ evidence_id: 2, caption: "Dua" }, { evidence_id: 1, caption: "Satu" }]);
    expect(findingApi.updateFinding).not.toHaveBeenCalled();
    await saved();
    // Mengetik di isian lain tidak mengembalikan keterangan dan urutan yang lama.
    await user.type(editor().getByLabelText("Description"), "!");
    await called(findingApi.updateFinding);
    await saved();
    expect(findingApi.arrangeEvidence).toHaveBeenCalledTimes(1);
    expect(within(editor().getByRole("listitem", { name: "Screenshot 1" })).getByLabelText("Caption")).toHaveValue("Dua");
    // Technical writer tidak punya hak menambah foto.
    expect(editor().queryByRole("button", { name: "Add screenshot" })).not.toBeInTheDocument();
  });
});

describe("preview", () => {
  const preview = () => within(screen.getByRole("region", { name: "Preview" }));

  it("bagian yang dibuka, atau seluruh report", async () => {
    const user = await openTab();
    expect(await preview().findByRole("img", { name: "Page 1 of 1" })).toBeInTheDocument();
    expect(lastQuery(report.getReportPdf)).toEqual({ assetId: undefined, part: "details" });
    await user.click(preview().getByRole("button", { name: "Whole report" }));
    await waitFor(() => expect(lastQuery(report.getReportPdf)).toEqual({ assetId: undefined, part: undefined }));
    // Pindah bagian tidak membuat ulang report yang sama.
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    await editor().findByLabelText("Text");
    expect(report.getReportPdf).toHaveBeenCalledTimes(2);
  });

  it("preview sederhana diperkecil sampai selebar kolomnya, tidak terpotong", async () => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(427);
    report.getReportPdf.mockRejectedValue(new ApiError("off", 503));
    await openTab();
    expect(await screen.findByTitle("Report preview")).toHaveStyle({ transform: "scale(0.5)", width: "200%", height: "200%" });
    width.mockRestore();
  });

  it("konverter PDF mati: preview sederhana dari file Word, tanpa mencoba PDF terus-menerus", async () => {
    report.getReportPdf.mockRejectedValue(new ApiError("off", 503));
    const user = await openTab();
    const frame = await screen.findByTitle("Report preview");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame).toHaveAttribute("srcdoc", expect.stringContaining("Isi DOCX"));
    expect(frame).not.toHaveAttribute("srcdoc", expect.stringContaining("https://luar.test"));
    // Lembar yang hanya berisi kop dibuang, yang berisi gambar tidak.
    expect(frame.getAttribute("srcdoc")!.match(/<section/g)).toHaveLength(2);
    expect(preview().getByText(/Simple preview/)).toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    await waitFor(() => expect(lastQuery(report.downloadReportDocx)).toEqual({ assetId: undefined, part: "statement" }));
    expect(report.getReportPdf).toHaveBeenCalledTimes(1);
    report.getReportPdf.mockResolvedValue(pdf);
    await user.click(await preview().findByRole("button", { name: "Try the full preview" }));
    expect(await preview().findByRole("img", { name: "Page 1 of 1" })).toBeInTheDocument();
  });

  it("galat lain dari server tampil dan bisa dicoba lagi", async () => {
    report.getReportPdf.mockRejectedValueOnce(new ApiError("The report preview could not be created.", 500));
    const user = await openTab();
    expect(await preview().findByText("The report preview could not be created.")).toBeInTheDocument();
    expect(report.downloadReportDocx).not.toHaveBeenCalled();
    await user.click(preview().getByRole("button", { name: "Try again" }));
    expect(await preview().findByRole("img", { name: "Page 1 of 1" })).toBeInTheDocument();
  });

  it.each([["Word (.docx)", "docx"], ["PDF (.pdf)", "pdf"]])("Download %s menyimpan dulu, lalu seluruh report", async (item, extension) => {
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    const user = await openTab();
    await user.type(editor().getByLabelText("Technical Writer"), "!");
    await user.click(preview().getByRole("button", { name: "Download" }));
    await user.click(await screen.findByRole("menuitem", { name: item }));
    await waitFor(() => expect(names).toEqual([`initial-report-vapt-e-commerce-20261120.${extension}`]));
    expect(report.saveReportForm).toHaveBeenCalledTimes(1);
    const file = extension === "pdf" ? report.getReportPdf : report.downloadReportDocx;
    expect(file).toHaveBeenCalledWith(4, { assetId: undefined });
    click.mockRestore();
  });

  it("tidak mengunduh report yang ketinggalan perubahan terakhir", async () => {
    const user = await openTab();
    await user.clear(version());
    await user.click(preview().getByRole("button", { name: "Download" }));
    await user.click(await screen.findByRole("menuitem", { name: "Word (.docx)" }));
    expect(await preview().findByText("This part has changes that are not saved yet.")).toBeInTheDocument();
    expect(report.downloadReportDocx).not.toHaveBeenCalled();
  });
});

describe("akses", () => {
  it("tanpa hak print menjelaskan sebabnya", async () => {
    open("/projects/4/report", "project_manager", { menu: "report", right: "can_print" });
    expect(await screen.findByText("You cannot write reports")).toBeInTheDocument();
    expect(report.getReportForm).not.toHaveBeenCalled();
  });

  it("form gagal dimuat: galatnya tampil", async () => {
    report.getReportForm.mockRejectedValue(new ApiError("project not found", 404));
    open("/projects/4/report");
    expect(await screen.findByText("project not found")).toBeInTheDocument();
  });
});

describe("menu Reports", () => {
  const pick = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
    await user.click(await screen.findByRole("combobox", { name: "Project" }));
    await user.click(await screen.findByRole("option", { name }));
  };

  it("memilih proyek membuka editornya di halaman yang sama", async () => {
    const user = open("/reports", "project_manager");
    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(await screen.findByText("Its report opens here, with the preview next to it.")).toBeInTheDocument();
    expect(report.getReportForm).not.toHaveBeenCalled();
    await pick(user, /VAPT E-Commerce/);
    await outlineReady();
    expect(version()).toHaveValue("1.0");
    expect(screen.getByTestId("url")).toHaveTextContent("/reports?project=4");
  });

  it("ganti proyek menyimpan ketikan terakhir, dan bagian yang dibuka mulai dari awal", async () => {
    const user = open("/reports?project=4&part=statement");
    await user.type(await screen.findByLabelText("Text"), "!");
    await pick(user, /Proyek Lain/);
    await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent("/reports?project=6"));
    await outlineReady();
    expect(version()).toBeInTheDocument();
    expect(report.saveReportText).toHaveBeenCalledWith(4, "statement", "Teks statement!", 0);
    expect(outline().getByText(/parts finished/)).toBeInTheDocument();
  });

  it.each([
    ["project_manager", ["Proyek Lain · PT Klien", "VAPT E-Commerce · PT Klien"]],
    ["technical_writer", ["Proyek Draft · PT Klien", "Proyek Lain · PT Klien", "VAPT E-Commerce · PT Klien"]],
  ] as const)("daftar proyek untuk %s", async (role, names) => {
    const user = open("/reports", role);
    await user.click(await screen.findByRole("combobox", { name: "Project" }));
    const list = await screen.findByRole("listbox");
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(names);
  });

  it("belum ada proyek yang sampai tahap report", async () => {
    projectApi.listAllProjects.mockResolvedValue({ data: [project(7, "Proyek Draft", "Draft")] });
    open("/reports", "project_manager");
    expect(await screen.findByText("No reports yet")).toBeInTheDocument();
  });

  it("tanpa hak Projects menjelaskan sebabnya, bukan menampilkan galat server", async () => {
    open("/reports", "project_manager", { menu: "projects", right: "can_read" });
    expect(await screen.findByText("You do not have access to projects")).toBeInTheDocument();
    expect(projectApi.listAllProjects).not.toHaveBeenCalled();
  });
});
