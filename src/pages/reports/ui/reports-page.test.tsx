import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, Outlet, RouterProvider, useLocation } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "@/entities/finding";
import type { ReportComment, ReportFormData, ReportPart } from "@/entities/report";
import { useSession } from "@/entities/session";
import { ApiError } from "@/shared/api";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { fillRichText, richTextOf } from "@/shared/testing/rich-text";
import { withoutRights } from "@/shared/testing/without-rights";
import { ReportPage, ReportsIndexPage } from "./reports-page";

const report = vi.hoisted(() => ({
  getReportForm: vi.fn(), saveReportForm: vi.fn(), listReportParts: vi.fn(), saveReportText: vi.fn(),
  saveReportStatus: vi.fn(), getReportPdf: vi.fn(), downloadReportDocx: vi.fn(),
  listReportComments: vi.fn(), addReportComment: vi.fn(), replyToReportComment: vi.fn(), resolveReportComment: vi.fn(),
}));
const findingApi = vi.hoisted(() => ({
  listFindings: vi.fn(), getFinding: vi.fn(), createFinding: vi.fn(), updateFinding: vi.fn(), arrangeEvidence: vi.fn(),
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
  openPdf: async () => ({
    pages: Array.from({ length: 4 }, () => ({ width: 600, height: 800, render: async () => {}, find: async () => undefined })),
    // Statement tidak ditemukan; IDOR ada di halaman terakhir.
    headings: async () => [
      { title: "KERAHASIAAN DOKUMEN", page: 1, top: 0 }, { title: "1.1 Pendahuluan", page: 2, top: 100 },
      { title: "ABC-H-001", page: 3, top: 50 }, { title: "ABC-C-001", page: 3, top: 400 },
    ],
    close: () => {},
  }),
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

const member = (sys_user_id: number, full_name: string, role_name: string) => ({
  resource_id: sys_user_id, user_id: sys_user_id,
  user: { user_id: sys_user_id, full_name, sys_user_id, sys_user: { sys_user_id, username: full_name, email: "a@b.c", role_id: 1, roles: [{ role_id: 1, role_name }] } },
});
const DETAIL = {
  ...project(4, "VAPT E-Commerce", "Initial Report"), mandays: [], stages: [],
  assets: ASSETS.map((a) => ({ ...a, mandays: 1, project_id: 4 })),
  resources: [member(1, "Budi Santoso", "pentester"), member(2, "Citra Lestari", "pentester"), member(3, "Eka Putri", "technical_writer")],
};
const comment = (over: Partial<ReportComment> = {}): ReportComment => ({
  comment_id: 1, part: "finding:9", text: "Terlalu umum.", author_id: 2, author_name: "Andi Wijaya", author_role: "project_manager",
  created_at: "2026-12-22T14:05:00Z", resolved_at: null, resolved_by: "", can_resolve: true, replies: [], ...over,
});

const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
const docx = new Blob(["docx"]);

function Shell() {
  const { pathname, search } = useLocation();
  return <><output data-testid="url">{pathname + search}</output><Link to="/lain">Halaman lain</Link><Outlet /></>;
}

function open(path: string, role: BuiltInRole = "technical_writer", off?: { menu: string; right: "can_read" | "can_print" | "can_create" }) {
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
const toolbar = () => editor().queryByRole("toolbar", { name: "Text formatting" });
const box = (label: string) => editor().findByLabelText(label);
/** Pilih seluruh isi kotak, lalu pencet satu tombol toolbar. */
const format = async (user: ReturnType<typeof userEvent.setup>, label: string, tool: string) => {
  await user.click(await box(label));
  await user.keyboard("{Control>}a{/Control}");
  await user.click(within(toolbar()!).getByRole("button", { name: tool }));
};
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
  projectApi.getProject.mockResolvedValue(DETAIL);
  report.listReportComments.mockReset().mockResolvedValue([]);
  report.addReportComment.mockReset().mockImplementation(async (_: number, part: string, text: string) => comment({ comment_id: 50, part, text, author_id: 1, author_name: "Saya" }));
  findingApi.uploadEvidence.mockReset().mockResolvedValue({});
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
    expect(richTextOf(await box("Text"))).toBe("Teks reconnaissance");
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
    expect(richTextOf(await box("Text"))).toBe("Teks statement");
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
    fillRichText(await box("Text"), "Teks statement baru");
    await user.click(screen.getByRole("link", { name: "Halaman lain" }));
    expect(await screen.findByText("Isi halaman lain")).toBeInTheDocument();
    expect(report.saveReportText.mock.calls).toEqual([[4, "statement", "Teks statement baru", 0]]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Use template text mengembalikan teks bawaan", async () => {
    report.listReportParts.mockResolvedValue(PARTS.map((p) => (p.part === "statement" ? { ...p, text: "Tulisan sendiri" } : p)));
    const user = await openTab("?part=statement");
    expect(richTextOf(await box("Text"))).toBe("Tulisan sendiri");
    await user.click(editor().getByRole("button", { name: "Use template text" }));
    await called(report.saveReportText);
    expect(report.saveReportText).toHaveBeenCalledWith(4, "statement", "Teks statement", 0);
    expect(editor().getByRole("button", { name: "Use template text" })).toBeDisabled();
    expect(richTextOf(await box("Text"))).toBe("Teks statement");
  });

  it("format dari toolbar tersimpan, dan teks bawaan bisa dipakai lagi", async () => {
    const user = await openTab("?part=statement");
    await format(user, "Text", "Bold");
    await called(report.saveReportText);
    expect(report.saveReportText).toHaveBeenCalledWith(4, "statement", "[b]Teks statement[/b]", 0);
    expect(editor().getByRole("button", { name: "Use template text" })).toBeEnabled();
    await saved();
  });

  it("diubah orang lain di saat yang sama: kedua teks tampil dengan formatnya", async () => {
    report.saveReportText.mockRejectedValueOnce(new ApiError("Someone else changed this part", 409));
    const user = await openTab("?part=statement");
    await format(user, "Text", "Bold");
    report.listReportParts.mockResolvedValue(PARTS.map((p) => (p.part === "statement" ? { ...p, text: "[i]Punya PM[/i]\n- satu\n- dua", revision: 1 } : p)));
    const notice = await editor().findByRole("region", { name: "Text" }, { timeout: 4000 });
    expect(notice.querySelector("strong")).toHaveTextContent("Teks statement");
    expect(notice.querySelector("em")).toHaveTextContent("Punya PM");
    expect(within(notice).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["satu", "dua"]);
    expect(notice).not.toHaveTextContent(/\[\/?[bi]\]/);
    await user.click(within(notice).getByRole("button", { name: "Use theirs" }));
    expect(richTextOf(await box("Text"))).toBe("Punya PM\n- satu\n- dua");
    expect((await box("Text")).querySelector("em")).toHaveTextContent("Punya PM");
    await saved();
    expect(report.saveReportText).toHaveBeenCalledTimes(1);
  });

  it("teks yang kepanjangan disebut dan tidak dikirim", async () => {
    await openTab("?part=statement");
    fillRichText(await box("Text"), "x".repeat(20_001));
    expect(await box("Text")).toHaveAccessibleDescription("At most 20,000 characters");
    expect(await editor().findByText("Not saved: The text can be at most 20,000 characters")).toBeInTheDocument();
    expect(report.saveReportText).not.toHaveBeenCalled();
  });

  it("Project summary punya teks pembuka dan tujuan", async () => {
    await openTab("?part=project_summary");
    fillRichText(await box("Objective"), "Teks objective!");
    await called(report.saveReportText);
    expect(report.saveReportText).toHaveBeenCalledWith(4, "objective", "Teks objective!", 0);
    expect(richTextOf(await box("Opening text"))).toBe("Teks project_summary");
    expect(editor().getAllByRole("toolbar")).toHaveLength(1);
  });
});

describe("toolbar format", () => {
  it("hanya di bagian yang punya teks berformat", async () => {
    const user = await openTab();
    expect(version()).toBeInTheDocument();
    expect(toolbar()).not.toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    await box("Text");
    expect(toolbar()).toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /SQL Injection/ }));
    await box("Description");
    expect(toolbar()).toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /Report details/ }));
    await waitFor(() => expect(toolbar()).not.toBeInTheDocument());
  });

  it("di atas bagian yang digulir, jadi selalu terlihat", async () => {
    await openTab("?part=finding:9");
    const description = await box("Description");
    const scroller = description.closest("[data-slot='part-body']");
    expect(scroller).not.toBeNull();
    expect(scroller).not.toContainElement(toolbar());
  });
});

describe("status bagian", () => {
  const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(editor().getByRole("combobox", { name: "Status of this part" }));
    await user.click(screen.getByRole("option", { name }));
  };

  it("menandai selesai menyimpan ketikan dulu, supaya statusnya tidak dibuka lagi", async () => {
    const user = await openTab("?part=statement");
    fillRichText(await box("Text"), "Teks statement!");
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
    fillRichText(await box("Description"), "Uraian lama ditambah");
    const notice = within(await editor().findByRole("region", { name: "Description" }, { timeout: 4000 }));
    expect(notice.getByText("Uraian lama ditambah")).toBeInTheDocument();
    expect(notice.getByText("Punya pentester")).toBeInTheDocument();
    expect(editor().getByText("Not saved: choose which text to keep")).toBeInTheDocument();
    // Isian lain yang ia ubah langsung masuk.
    expect(richTextOf(await box("Impact"))).toBe("Dampak baru");
    await user.click(notice.getByRole("button", { name: "Use theirs" }));
    expect(richTextOf(await box("Description"))).toBe("Punya pentester");
    await saved();
    expect(findingApi.updateFinding).toHaveBeenCalledTimes(1);
  });

  it("format temuan tersimpan sendiri", async () => {
    const user = await openTab("?part=finding:9");
    await format(user, "Description", "Underline");
    await called(findingApi.updateFinding);
    expect(findingApi.updateFinding).toHaveBeenCalledWith(9, { description: "[u]Uraian lama[/u]", updated_at: "2026-12-22T09:00:00Z" });
    await saved();
  });

  it("teks berformat yang bertabrakan tampil dengan formatnya, isian lain apa adanya", async () => {
    const theirs = finding({ description: "[b]Punya[/b] pentester", endpoint: "/a[b]x[/b]", updated_at: "2026-12-22T09:03:00Z" });
    findingApi.updateFinding.mockRejectedValueOnce(new ApiError("Someone else changed this finding", 409));
    findingApi.getFinding.mockResolvedValue(theirs);
    const user = await openTab("?part=finding:9");
    await format(user, "Description", "Italic");
    await user.type(editor().getByLabelText("Endpoint"), "/saya");
    const notice = await editor().findByRole("region", { name: "Description" }, { timeout: 4000 });
    expect(notice.querySelector("em")).toHaveTextContent("Uraian lama");
    expect(notice.querySelector("strong")).toHaveTextContent("Punya");
    expect(notice).not.toHaveTextContent("[b]");
    expect(within(editor().getByRole("region", { name: "Endpoint" })).getByText("/a[b]x[/b]")).toBeInTheDocument();
  });

  it("teks temuan yang kepanjangan: pesannya di kotaknya, tidak dikirim", async () => {
    await openTab("?part=finding:9");
    fillRichText(await box("Impact"), "x".repeat(20_001));
    await waitFor(async () => expect(await box("Impact")).toHaveAttribute("aria-invalid", "true"));
    expect(findingApi.updateFinding).not.toHaveBeenCalled();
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
    fillRichText(await box("Description"), "Uraian lama!");
    await called(findingApi.updateFinding);
    await saved();
    expect(findingApi.arrangeEvidence).toHaveBeenCalledTimes(1);
    expect(within(editor().getByRole("listitem", { name: "Screenshot 1" })).getByLabelText("Caption")).toHaveValue("Dua");
  });
});

describe("foto di report (technical writer)", () => {
  const photo = (evidence_id: number, uploaded_by = 1) => ({ evidence_id, file_name: `${evidence_id}.png`, s3_bucket: "local", s3_key: String(evidence_id), caption: "", uploaded_by });
  const png = (name = "layar.png", type = "image/png") => new File(["x"], name, { type });
  const zone = () => editor().findByRole("group", { name: "Add screenshots" });
  const clipboard = (files: File[], text = "") => ({ clipboardData: { files, getData: () => text } });

  it("memilih file langsung mengunggahnya ke temuan", async () => {
    const user = await openTab("?part=finding:9");
    await zone();
    await user.upload(editor().getByLabelText("Screenshot files"), [png("a.png"), png("b.jpg", "image/jpeg")]);
    await called(findingApi.uploadEvidence, 2);
    expect(findingApi.uploadEvidence.mock.calls.map(([id, file]) => [id, (file as File).name])).toEqual([[9, "a.png"], [9, "b.jpg"]]);
  });

  it("menjatuhkan file di mana saja di isian temuan", async () => {
    await openTab("?part=finding:9");
    const target = await box("Description");
    fireEvent.dragOver(target, { dataTransfer: { types: ["Files"], files: [png()] } });
    expect(within(await zone()).getByText("Drop the screenshots here")).toBeInTheDocument();
    fireEvent.drop(target, { dataTransfer: { types: ["Files"], files: [png()] } });
    await called(findingApi.uploadEvidence);
    expect(within(await zone()).queryByText("Drop the screenshots here")).not.toBeInTheDocument();
  });

  it("menempel gambar dari clipboard; teks yang ditempel bukan foto", async () => {
    await openTab("?part=finding:9");
    await zone();
    fireEvent.paste(document.body, clipboard([png()], "teks dari Word"));
    fireEvent.paste(document.body, clipboard([]));
    expect(findingApi.uploadEvidence).not.toHaveBeenCalled();
    fireEvent.paste(await box("Description"), clipboard([png("image.png")]));
    await called(findingApi.uploadEvidence);
  });

  it("tempelan berikutnya selama yang pertama diunggah ikut antre, dan tetap dihitung ke batas lima", async () => {
    findingApi.listFindings.mockResolvedValue([finding({ evidences: [1, 2, 3].map((id) => photo(id)) })]);
    let finish = () => {};
    findingApi.uploadEvidence.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({}); }));
    await openTab("?part=finding:9");
    await zone();
    for (const name of ["satu.png", "dua.png"]) fireEvent.paste(document.body, clipboard([png(name)]));
    await called(findingApi.uploadEvidence);
    fireEvent.paste(document.body, clipboard([png("tiga.png")]));
    expect(await editor().findByText("At most 5 photos per finding. Remove one to add another.")).toBeInTheDocument();
    finish();
    await called(findingApi.uploadEvidence, 2);
    expect(findingApi.uploadEvidence.mock.calls.map(([, file]) => (file as File).name)).toEqual(["satu.png", "dua.png"]);
  });

  it("tidak menerima tempelan selama yang terbuka tab Comments atau bagian lain", async () => {
    const user = await openTab("?part=finding:9");
    await zone();
    await user.click(editor().getByRole("button", { name: "Comments (0)" }));
    fireEvent.paste(document.body, clipboard([png()]));
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    await box("Text");
    fireEvent.paste(document.body, clipboard([png()]));
    expect(findingApi.uploadEvidence).not.toHaveBeenCalled();
  });

  it("file yang bukan gambar ditolak dengan sebabnya, dan paling banyak lima", async () => {
    findingApi.listFindings.mockResolvedValue([finding({ evidences: [1, 2, 3, 4].map((id) => photo(id)) })]);
    await openTab("?part=finding:9");
    await zone();
    fireEvent.drop(await box("Description"), { dataTransfer: { types: ["Files"], files: [png("a.pdf", "application/pdf")] } });
    expect(await editor().findByText("a.pdf must be a PNG or JPEG photo of at most 5 MB.")).toBeInTheDocument();
    fireEvent.drop(await box("Description"), { dataTransfer: { types: ["Files"], files: [png(), png()] } });
    expect(await editor().findByText("At most 5 photos per finding. Remove one to add another.")).toBeInTheDocument();
    expect(findingApi.uploadEvidence).not.toHaveBeenCalled();
  });

  it("menghapus foto yang diunggah pentester", async () => {
    findingApi.listFindings.mockResolvedValue([finding({ evidences: [photo(7, 99)] })]);
    findingApi.deleteEvidence.mockResolvedValue({});
    const user = await openTab("?part=finding:9");
    await user.click(await editor().findByRole("button", { name: "Delete screenshot 1" }));
    await user.click(await screen.findByRole("button", { name: "Delete screenshot" }));
    await called(findingApi.deleteEvidence);
    expect(findingApi.deleteEvidence).toHaveBeenCalledWith(7);
  });
});

describe("tambah temuan (technical writer)", () => {
  const dialog = async () => within(await screen.findByRole("dialog", { name: "Add finding" }));
  const choose = async (user: ReturnType<typeof userEvent.setup>, label: string, option: string) => {
    await user.click((await dialog()).getByRole("combobox", { name: label }));
    await user.click(await screen.findByRole("option", { name: option }));
  };

  it("atas nama pentester yang menemukannya, lalu temuannya terbuka", async () => {
    findingApi.createFinding.mockImplementation(async (_: number, body: Partial<Finding>) => finding({ vulna_id: 11, asset_id: 7, custom_title: "SSRF", finding_code: "ABC-M-001", severity: "Medium", pentester_id: body.pentester_id, asset: SECOND.asset }));
    const user = await openTab("?asset=6");
    await user.click(outline().getByRole("button", { name: "Add finding" }));
    await user.type((await dialog()).getByLabelText("Title"), "  SSRF ");
    await choose(user, "Asset", "Checkout API (API)");
    await choose(user, "Severity", "Medium");
    await user.click((await dialog()).getByRole("combobox", { name: "Found by" }));
    // Hanya pentester di tim proyek.
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Budi Santoso", "Citra Lestari"]);
    await user.click(screen.getByRole("option", { name: "Citra Lestari" }));
    await user.click((await dialog()).getByRole("button", { name: "Add finding" }));
    await called(findingApi.createFinding);
    expect(findingApi.createFinding).toHaveBeenCalledWith(4, { custom_title: "SSRF", asset_id: 7, severity: "Medium", pentester_id: 2 });
    await waitFor(() => expect(outline().getByRole("button", { name: /SSRF/ })).toHaveAttribute("aria-current", "true"));
    // Asset yang dipilih sebelumnya bukan asset temuan ini, jadi pilihannya dilepas.
    expect(screen.getByTestId("url")).toHaveTextContent("/projects/4/report?part=finding%3A11");
    expect(await editor().findByLabelText("Vulnerability Name")).toHaveValue("SSRF");
  });

  it("yang belum diisi disebut dan tidak dikirim; galat server tampil", async () => {
    findingApi.createFinding.mockRejectedValue(new ApiError("Choose a pentester who is on this project's team.", 400));
    const user = await openTab();
    await user.click(outline().getByRole("button", { name: "Add finding" }));
    await user.click((await dialog()).getByRole("button", { name: "Add finding" }));
    for (const text of ["Enter a title", "Choose the severity", "Choose who found it"]) expect((await dialog()).getByText(text)).toBeInTheDocument();
    expect(findingApi.createFinding).not.toHaveBeenCalled();
    await user.type((await dialog()).getByLabelText("Title"), "SSRF");
    await choose(user, "Severity", "Medium");
    await choose(user, "Found by", "Budi Santoso");
    await user.click((await dialog()).getByRole("button", { name: "Add finding" }));
    expect(await (await dialog()).findByText("Choose a pentester who is on this project's team.")).toBeInTheDocument();
  });

  it("belum ada pentester di tim: dijelaskan, tidak bisa disimpan", async () => {
    projectApi.getProject.mockResolvedValue({ ...DETAIL, resources: [] });
    const user = await openTab();
    await user.click(outline().getByRole("button", { name: "Add finding" }));
    expect((await dialog()).getByText("No pentester is on this project's team yet. Add one in the Asset tab first.")).toBeInTheDocument();
    expect((await dialog()).getByRole("button", { name: "Add finding" })).toBeDisabled();
  });
});

describe("pentester", () => {
  const theirs = finding({ vulna_id: 12, pentester_id: 2, custom_title: "XSS", finding_code: "ABC-M-001", severity: "Medium", pentester: { sys_user_id: 2, username: "citra", email: "c@b.c", role_id: 4, profile: { user_id: 2, full_name: "Citra Lestari" } } });
  beforeEach(() => { findingApi.listFindings.mockResolvedValue([finding(), theirs]); });

  it("temuan sendiri: isian dan status bisa diedit, foto hanya dilihat", async () => {
    findingApi.listFindings.mockResolvedValue([finding({ evidences: [{ evidence_id: 1, file_name: "a.png", s3_bucket: "local", s3_key: "1", caption: "Halaman login", uploaded_by: 1 }] }), theirs]);
    await openTab("?part=finding:9", "pentester");
    expect(await editor().findByLabelText("Vulnerability Name")).toHaveValue("SQL Injection");
    expect(editor().getByRole("combobox", { name: "Status of this part" })).toBeInTheDocument();
    expect(outline().getByRole("button", { name: /SQL Injection/ })).toHaveTextContent("You can edit");
    const shots = within(editor().getByRole("region", { name: "Screenshots" }));
    expect(shots.getByText("Halaman login")).toBeInTheDocument();
    expect(shots.getByText("Here only the Technical Writer adds and removes screenshots. Add yours in the Findings tab.")).toBeInTheDocument();
    expect(shots.queryByRole("button")).not.toBeInTheDocument();
    expect(shots.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.paste(document.body, { clipboardData: { files: [new File(["x"], "a.png", { type: "image/png" })], getData: () => "" } });
    expect(findingApi.uploadEvidence).not.toHaveBeenCalled();
  });

  it("temuan orang lain: terkunci, tapi bisa dikomentari", async () => {
    report.listReportComments.mockResolvedValue([comment({ part: "finding:12" })]);
    const user = await openTab("?part=finding:12", "pentester");
    expect(editor().getByText(/Found by Citra Lestari\. Only Citra Lestari and the Technical Writer edit this finding\./)).toBeInTheDocument();
    expect(editor().queryByLabelText("Vulnerability Name")).not.toBeInTheDocument();
    expect(editor().queryByRole("combobox")).not.toBeInTheDocument();
    expect(editor().getByText("In progress")).toBeInTheDocument();
    expect(outline().getByRole("button", { name: /XSS/ })).not.toHaveTextContent("You can edit");
    expect(await editor().findByText("Terlalu umum.")).toBeInTheDocument();
    await user.type(editor().getByLabelText("Add a comment"), "Endpoint-nya salah");
    await user.click(editor().getByRole("button", { name: "Add comment" }));
    await called(report.addReportComment);
    expect(report.addReportComment).toHaveBeenCalledWith(4, "finding:12", "Endpoint-nya salah");
    expect(await editor().findByText("Endpoint-nya salah")).toBeInTheDocument();
    expect(editor().getByLabelText("Add a comment")).toHaveValue("");
  });

  it("teks dan data report terkunci, dan tidak ada tombol Add finding", async () => {
    const user = await openTab("", "pentester");
    expect(editor().getByText(/Only the Technical Writer edits this part\./)).toBeInTheDocument();
    expect(editor().queryByLabelText("Technical Writer")).not.toBeInTheDocument();
    expect(outline().queryByRole("button", { name: "Add finding" })).not.toBeInTheDocument();
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    expect(await editor().findByText(/Only the Technical Writer edits this part\./)).toBeInTheDocument();
    expect(toolbar()).not.toBeInTheDocument();
  });
});

describe("komentar di editor", () => {
  it("jumlah yang terbuka tampil di daftar isi dan di tab", async () => {
    report.listReportComments.mockResolvedValue([comment(), comment({ comment_id: 2 }), comment({ comment_id: 3, resolved_at: "2026-12-23T01:00:00Z", resolved_by: "Tia" })]);
    await openTab("?part=finding:9");
    expect(await outline().findByRole("img", { name: "2 open comments" })).toBeInTheDocument();
    expect(await editor().findByRole("button", { name: "Comments (2)" })).toBeInTheDocument();
  });

  it("membuka tab Comments tidak membuang ketikan yang belum sah", async () => {
    const user = await openTab();
    await user.clear(version());
    await user.click(editor().getByRole("button", { name: "Comments (0)" }));
    expect(editor().getByText("No comments on this part yet.")).toBeInTheDocument();
    expect(editor().getByText("Not saved: Version is required")).toBeInTheDocument();
    await user.click(editor().getByRole("button", { name: "Edit" }));
    expect(version()).toHaveValue("");
  });

  it("membalas dan menyelesaikan", async () => {
    report.listReportComments.mockResolvedValue([comment()]);
    report.replyToReportComment.mockResolvedValue(comment({ replies: [{ comment_id: 9, text: "Sudah saya ubah", author_id: 1, author_name: "Tia", author_role: "technical_writer", created_at: "2026-12-23T01:00:00Z" }] }));
    report.resolveReportComment.mockResolvedValue(comment({ resolved_at: "2026-12-23T01:00:00Z", resolved_by: "Tia" }));
    const user = await openTab("?part=finding:9");
    await user.click(await editor().findByRole("button", { name: "Comments (1)" }));
    const card = within(editor().getByRole("article"));
    expect(card.getByText("Andi Wijaya")).toBeInTheDocument();
    expect(card.getByText(/Project Manager/)).toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Reply" }));
    expect(card.getByLabelText("Your reply")).toHaveFocus();
    await user.type(card.getByLabelText("Your reply"), "Sudah saya ubah");
    await user.click(card.getByRole("button", { name: "Send reply" }));
    expect(await editor().findByText("Sudah saya ubah")).toBeInTheDocument();
    expect(report.replyToReportComment).toHaveBeenCalledWith(1, "Sudah saya ubah");
    await user.click(within(editor().getByRole("article")).getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(report.resolveReportComment).toHaveBeenCalledWith(1, true));
    expect(await editor().findByRole("button", { name: "Comments (0)" })).toBeInTheDocument();
    // Tetap tampil di bagiannya, dan bisa dibuka lagi.
    expect(editor().getByText(/Resolved by Tia/)).toBeInTheDocument();
    expect(editor().getByRole("button", { name: "Reopen" })).toBeInTheDocument();
    expect(editor().queryByRole("button", { name: "Reply" })).not.toBeInTheDocument();
  });

  it("komentar gagal dikirim: teksnya tetap ada", async () => {
    report.addReportComment.mockRejectedValue(new ApiError("Cannot reach the server.", 0));
    const user = await openTab();
    await user.click(editor().getByRole("button", { name: "Comments (0)" }));
    await user.type(editor().getByLabelText("Add a comment"), "Halo");
    await user.click(editor().getByRole("button", { name: "Add comment" }));
    expect(await editor().findByText("Cannot reach the server.")).toBeInTheDocument();
    expect(editor().getByLabelText("Add a comment")).toHaveValue("Halo");
  });

  it("komentar yang belum dikirim masih ada saat kembali ke bagiannya", async () => {
    const user = await openTab("?part=statement");
    await user.click(editor().getByRole("button", { name: "Comments (0)" }));
    await user.type(editor().getByLabelText("Add a comment"), "Belum selesai");
    await user.click(outline().getByRole("button", { name: /Confidentiality/ }));
    await user.click(editor().getByRole("button", { name: "Comments (0)" }));
    expect(editor().getByLabelText("Add a comment")).toHaveValue("");
    await user.click(outline().getByRole("button", { name: /Statement/ }));
    await user.click(editor().getByRole("button", { name: "Comments (0)" }));
    expect(editor().getByLabelText("Add a comment")).toHaveValue("Belum selesai");
  });
});

describe.each(["project_manager", "tech_lead"] as const)("layar baca %s", (role) => {
  const comments = () => within(screen.getByRole("region", { name: "Comments" }));
  const pages = () => screen.findByRole("group", { name: "Report pages" });
  const pick = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(comments().getByRole("combobox", { name: "Comment on" }));
    await user.click(await screen.findByRole("option", { name }));
  };

  it("seluruh report tanpa editor, bisa diunduh", async () => {
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    const user = await openTab("", role);
    expect(screen.queryByRole("region", { name: "Editor" })).not.toBeInTheDocument();
    expect(screen.getByText("Read only")).toBeInTheDocument();
    await called(report.getReportPdf);
    expect(lastQuery(report.getReportPdf)).toEqual({ assetId: undefined, part: undefined });
    expect(screen.queryByRole("button", { name: "This part" })).not.toBeInTheDocument();
    expect(outline().queryByRole("button", { name: "Add finding" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Download" }));
    await user.click(await screen.findByRole("menuitem", { name: "Word (.docx)" }));
    await waitFor(() => expect(names).toEqual(["initial-report-vapt-e-commerce-20261120.docx"]));
    click.mockRestore();
  });

  it("daftar komentar menyebut bagiannya; yang selesai di daftar sendiri", async () => {
    report.listReportComments.mockResolvedValue([
      comment(), comment({ comment_id: 2, part: "statement", text: "Typo", can_resolve: false }),
      comment({ comment_id: 3, part: "introduction", text: "Sudah oke", resolved_at: "2026-12-23T01:00:00Z", resolved_by: "Tia" }),
    ]);
    const user = await openTab("", role);
    expect(await comments().findByRole("button", { name: "Open (2)" })).toHaveAttribute("aria-pressed", "true");
    // Urut seperti di dokumen.
    const cards = comments().getAllByRole("article");
    expect(cards.map((c) => within(c).getAllByRole("button")[0]!.textContent)).toEqual(["Statement", "ABC-H-001 SQL Injection"]);
    expect(within(cards[0]!).queryByRole("button", { name: "Resolve" })).not.toBeInTheDocument();
    await user.click(comments().getByRole("button", { name: "Resolved (1)" }));
    expect(comments().getByText("Sudah oke")).toBeInTheDocument();
    expect(comments().getAllByRole("article")).toHaveLength(1);
  });

  it("menulis komentar untuk bagian yang dipilih", async () => {
    const user = await openTab("", role);
    await pick(user, "1.1 Introduction");
    // Elemen tersembunyi milik Select harus tertahan di form, bukan memanjangkan halaman.
    expect(comments().getByRole("combobox", { name: "Comment on" }).closest("form")).toHaveClass("relative");
    await user.type(comments().getByLabelText("Your comment"), "Tambahkan tujuan");
    await user.click(comments().getByRole("button", { name: "Add comment" }));
    await called(report.addReportComment);
    expect(report.addReportComment).toHaveBeenCalledWith(4, "introduction", "Tambahkan tujuan");
    expect(await comments().findByText("Tambahkan tujuan")).toBeInTheDocument();
    expect(comments().getByLabelText("Your comment")).toHaveValue("");
    expect(outline().getByRole("img", { name: "1 open comment" })).toBeInTheDocument();
  });

  it("komentar kosong tidak dikirim", async () => {
    const user = await openTab("", role);
    await user.type(comments().getByLabelText("Your comment"), "   ");
    await user.click(comments().getByRole("button", { name: "Add comment" }));
    expect(report.addReportComment).not.toHaveBeenCalled();
    expect(comments().getByLabelText("Your comment")).toHaveFocus();
  });

  it("tombol di dokumen memilih bagiannya: menulis yang baru, atau menunjukkan yang sudah ada", async () => {
    report.listReportComments.mockResolvedValue([comment(), comment({ comment_id: 3, resolved_at: "2026-12-23T01:00:00Z", resolved_by: "Tia" })]);
    const user = await openTab("", role);
    const document_ = within(await pages());
    await user.click(await document_.findByRole("button", { name: "Comment on 1.1 Introduction" }));
    expect(comments().getByLabelText("Your comment")).toHaveFocus();
    expect(comments().getByRole("combobox", { name: "Comment on" })).toHaveTextContent("1.1 Introduction");
    expect(outline().getByRole("button", { name: /Introduction/ })).toHaveAttribute("aria-current", "true");
    await user.click(comments().getByRole("button", { name: "Resolved (1)" }));
    await user.click(document_.getByRole("button", { name: "1 open comment on ABC-H-001 SQL Injection" }));
    expect(comments().getByRole("button", { name: "Open (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(within(comments().getByRole("article")).getByText("Terlalu umum.")).toBeInTheDocument();
  });

  it("menggulir dokumen menandai bagian yang dibaca, dan daftar isi menggulir dokumennya", async () => {
    const user = await openTab("", role);
    const scroller = await pages();
    await within(scroller).findByRole("button", { name: "Comment on 1.1 Introduction" });
    // Halaman 800 px dengan jarak 16: 1.1 ada di 16 + 2 x 816 + 100, dengan sisa 16 di atasnya.
    await user.click(outline().getByRole("button", { name: /Introduction/ }));
    expect(scroller.scrollTop).toBe(1732);
    scroller.scrollTop = 2700;
    fireEvent.scroll(scroller);
    expect(outline().getByRole("button", { name: /SQL Injection/ })).toHaveAttribute("aria-current", "true");
    expect(comments().getByRole("combobox", { name: "Comment on" })).toHaveTextContent("ABC-H-001 SQL Injection");
    // Selama ada yang diketik, tujuannya tidak ikut berganti.
    await user.type(comments().getByLabelText("Your comment"), "x");
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);
    expect(outline().getByRole("button", { name: /Report details/ })).toHaveAttribute("aria-current", "true");
    expect(comments().getByRole("combobox", { name: "Comment on" })).toHaveTextContent("ABC-H-001 SQL Injection");
  });

  it("bab yang dilipat tetap menunjukkan komentar dan bagian yang dibaca di dalamnya", async () => {
    report.listReportComments.mockResolvedValue([comment(), comment({ comment_id: 2, part: "finding:10" })]);
    const user = await openTab("?part=finding:9", role);
    await comments().findAllByRole("article");
    const chapter = () => outline().getByRole("button", { name: /3 Findings/ });
    expect(chapter()).not.toHaveAttribute("aria-current");
    expect(within(chapter()).queryByRole("img")).not.toBeInTheDocument();
    await user.click(chapter());
    expect(chapter()).toHaveAttribute("aria-current", "true");
    expect(within(chapter()).getByRole("img", { name: "2 open comments" })).toBeInTheDocument();
  });

  it("report satu asset: komentar temuan asset lain tidak ikut", async () => {
    report.listReportComments.mockResolvedValue([comment(), comment({ comment_id: 2, part: "finding:10", text: "IDOR juga" })]);
    const user = await openTab("", role);
    await comments().findByText("IDOR juga");
    await user.click(outline().getByRole("combobox", { name: "Report for" }));
    await user.click(screen.getByRole("option", { name: "Checkout API (API)" }));
    await waitFor(() => expect(lastQuery(report.getReportPdf)).toEqual({ assetId: 7, part: undefined }));
    expect(comments().queryByText("Terlalu umum.")).not.toBeInTheDocument();
    expect(comments().getByText("IDOR juga")).toBeInTheDocument();
  });

  it("komentar gagal dimuat: report tetap terbaca", async () => {
    report.listReportComments.mockRejectedValue(new ApiError("Cannot reach the server.", 0));
    const user = await openTab("", role);
    expect(await comments().findByText("Cannot reach the server.")).toBeInTheDocument();
    expect(await pages()).toBeInTheDocument();
    // Yang baru ditulis tidak tampil sendirian seolah-olah tidak ada yang lain: daftarnya diambil lagi.
    report.listReportComments.mockResolvedValue([comment(), comment({ comment_id: 50, part: "details", text: "Baru" })]);
    await user.type(comments().getByLabelText("Your comment"), "Baru");
    await user.click(comments().getByRole("button", { name: "Add comment" }));
    expect(await comments().findByText("Baru")).toBeInTheDocument();
    expect(comments().getByText("Terlalu umum.")).toBeInTheDocument();
  });
});

describe("preview", () => {
  const preview = () => within(screen.getByRole("region", { name: "Preview" }));

  it("bagian yang dibuka, atau seluruh report", async () => {
    const user = await openTab();
    expect(await preview().findByRole("img", { name: "Page 1 of 4" })).toBeInTheDocument();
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
    expect(await preview().findByRole("img", { name: "Page 1 of 4" })).toBeInTheDocument();
  });

  it("galat lain dari server tampil dan bisa dicoba lagi", async () => {
    report.getReportPdf.mockRejectedValueOnce(new ApiError("The report preview could not be created.", 500));
    const user = await openTab();
    expect(await preview().findByText("The report preview could not be created.")).toBeInTheDocument();
    expect(report.downloadReportDocx).not.toHaveBeenCalled();
    await user.click(preview().getByRole("button", { name: "Try again" }));
    expect(await preview().findByRole("img", { name: "Page 1 of 4" })).toBeInTheDocument();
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
    expect(await screen.findByText("You cannot see reports")).toBeInTheDocument();
    expect(report.getReportForm).not.toHaveBeenCalled();
  });

  it("tanpa hak komentar tapi boleh mengedit bagiannya: tetap bisa menyelesaikan", async () => {
    report.listReportComments.mockResolvedValue([comment()]);
    const user = open("/projects/4/report?part=finding:9", "technical_writer", { menu: "report", right: "can_create" });
    await user.click(await screen.findByRole("button", { name: "Comments (1)" }));
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
    for (const name of ["Reply", "Add comment"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("tanpa hak komentar: komentar hanya dibaca", async () => {
    report.listReportComments.mockResolvedValue([comment()]);
    open("/projects/4/report", "project_manager", { menu: "report", right: "can_create" });
    expect(await screen.findByText("Terlalu umum.")).toBeInTheDocument();
    for (const name of ["Reply", "Resolve", "Add comment", /^Comment on/]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Your comment")).not.toBeInTheDocument();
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
    const user = open("/reports");
    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(await screen.findByText("Its report opens here.")).toBeInTheDocument();
    expect(report.getReportForm).not.toHaveBeenCalled();
    await pick(user, /VAPT E-Commerce/);
    await outlineReady();
    expect(version()).toHaveValue("1.0");
    expect(screen.getByTestId("url")).toHaveTextContent("/reports?project=4");
  });

  it("ganti proyek menyimpan ketikan terakhir, dan bagian yang dibuka mulai dari awal", async () => {
    const user = open("/reports?project=4&part=statement");
    fillRichText(await screen.findByLabelText("Text"), "Teks statement!");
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
