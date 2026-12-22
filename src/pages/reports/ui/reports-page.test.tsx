import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportFormData } from "@/entities/report";
import { useSession } from "@/entities/session";
import { ApiError } from "@/shared/api";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { ReportPage, ReportsIndexPage } from "./reports-page";

const api = vi.hoisted(() => ({
  getReportForm: vi.fn(),
  saveReportForm: vi.fn(),
  getReportPdf: vi.fn(),
  downloadReportDocx: vi.fn(),
  listAllProjects: vi.fn(),
}));

vi.mock("docx-preview", () => ({
  renderAsync: async (_file: Blob, container: HTMLElement) => {
    container.innerHTML = '<p>Isi DOCX</p><a href="https://luar.test">luar</a>';
  },
}));
vi.mock("@/entities/report", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));
vi.mock("@/entities/project", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listAllProjects: api.listAllProjects,
}));

const formFor = (id: number, name: string): ReportFormData => ({
  form: {
    report_type: "Initial Report", version: "1.0", report_date: "2026-11-20",
    writer_name: "Tia Penulis", consultant_1: "", consultant_2: "", pm_name: "Budi Manajer",
  },
  project: { project_id: id, project_name: name, client_name: "PT Klien" },
  assets: id === 6 ? [] : [
    { assets_id: 6, asset_name: "Storefront", asset_type: "web" },
    { assets_id: 7, asset_name: "Checkout API", asset_type: "api" },
  ],
});

const project = (project_id: number, project_name: string, status_name: string) => ({
  project_id, project_name, client_name: "PT Klien", status: { status_process_id: 1, status_name },
});

const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
const docx = new Blob(["docx"]);

function Location() {
  return <output data-testid="url">{useLocation().search}</output>;
}

function open(path: string, role: BuiltInRole = "project_manager", off?: { menu: string; right: "can_read" | "can_print" }) {
  const user = sessionUserFor(role, 1);
  useSession.setState({ token: "token", user: off ? withoutRights(user, off.menu, off.right) : user });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Location />
        <Routes>
          <Route path="/reports" element={<ReportsIndexPage />} />
          <Route path="/projects/:projectId/report" element={<ReportPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const openTab = async (role?: BuiltInRole) => {
  const user = open("/projects/4/report", role);
  await screen.findByLabelText("Version");
  return user;
};
const previewButton = () => screen.getByRole("button", { name: "Preview report" });
const order = (mock: ReturnType<typeof vi.fn>) => mock.mock.invocationCallOrder[0]!;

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
  vi.unstubAllGlobals();
  api.getReportForm.mockImplementation(async (id: number) => formFor(id, id === 4 ? "VAPT E-Commerce" : "Proyek Lain"));
  api.saveReportForm.mockResolvedValue(undefined);
  api.getReportPdf.mockResolvedValue(pdf);
  api.downloadReportDocx.mockResolvedValue(docx);
  api.listAllProjects.mockResolvedValue({
    data: [
      project(7, "Proyek Draft", "Draft"),
      project(4, "VAPT E-Commerce", "Initial Report"),
      project(6, "Proyek Lain", "Done"),
    ],
  });
});

describe("tab Report", () => {
  it("langsung berupa form berisi data proyek, tanpa daftar temuan", async () => {
    await openTab();
    expect(screen.getByRole("heading", { level: 2, name: "Report" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Report type" })).toHaveTextContent("Initial Report");
    expect(screen.getByLabelText("Version")).toHaveValue("1.0");
    expect(screen.getByLabelText("Report date")).toHaveValue("2026-11-20");
    expect(screen.getByLabelText("Technical Writer")).toHaveValue("Tia Penulis");
    expect(screen.getByLabelText("Cybersecurity Consultant 1")).toHaveValue("");
    expect(screen.getByLabelText("Cybersecurity Consultant 2")).toHaveValue("");
    expect(screen.getByLabelText("Project Manager")).toHaveValue("Budi Manajer");
    expect(screen.getByText("No preview yet")).toBeInTheDocument();
    expect(screen.queryByLabelText("Project")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("Preview report menyimpan isian dulu, lalu menampilkan PDF di sebelah form", async () => {
    const user = await openTab();
    await user.type(screen.getByLabelText("Cybersecurity Consultant 1"), " Rina Konsultan ");
    await user.click(previewButton());

    expect(await screen.findByTitle("Report preview")).toHaveAttribute("src", expect.stringMatching(/^blob:report#/));
    expect(screen.getByRole("link", { name: "Open in new tab" })).toHaveAttribute("href", "blob:report");
    expect(api.saveReportForm).toHaveBeenCalledWith(4, { ...formFor(4, "").form, consultant_1: "Rina Konsultan" });
    expect(api.getReportPdf).toHaveBeenCalledWith(4, undefined);
    expect(order(api.saveReportForm)).toBeLessThan(order(api.getReportPdf));
    expect(screen.queryByText("No preview yet")).not.toBeInTheDocument();
  });

  it("report satu asset memakai asset yang dipilih", async () => {
    const user = await openTab();
    await user.click(screen.getByRole("tab", { name: "One asset" }));
    const asset = screen.getByRole("combobox", { name: "Asset" });
    expect(asset).toHaveTextContent("Storefront (Web App)");
    await user.click(asset);
    await user.click(screen.getByRole("option", { name: "Checkout API (API)" }));
    await user.click(previewButton());
    await screen.findByTitle("Report preview");
    expect(api.getReportPdf).toHaveBeenCalledWith(4, 7);
    expect(screen.getByText("Initial Report · Checkout API")).toBeInTheDocument();
  });

  it("memberi tahu kalau form berubah sesudah preview", async () => {
    const user = await openTab();
    await user.click(previewButton());
    await screen.findByTitle("Report preview");
    const note = /changed after this preview/;
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Version"), "1");
    expect(screen.getByText(note)).toBeInTheDocument();
    await user.click(previewButton());
    await waitFor(() => expect(screen.queryByText(note)).not.toBeInTheDocument());
    expect(api.saveReportForm).toHaveBeenLastCalledWith(4, expect.objectContaining({ version: "1.01" }));
  });

  it("isian wajib kosong: pesannya tampil dan tidak ada yang dikirim", async () => {
    const user = await openTab();
    await user.clear(screen.getByLabelText("Version"));
    await user.clear(screen.getByLabelText("Report date"));
    await user.click(previewButton());
    expect(await screen.findByText("Version is required")).toBeInTheDocument();
    expect(screen.getByText("Report date is required")).toBeInTheDocument();
    expect(api.saveReportForm).not.toHaveBeenCalled();
  });

  it("gagal menyimpan: tampil sebagai galat dan PDF tidak diminta", async () => {
    api.saveReportForm.mockRejectedValue(new ApiError("Version is too long", 400));
    const user = await openTab();
    await user.click(previewButton());
    expect(await screen.findByText("Version is too long")).toBeInTheDocument();
    expect(api.getReportPdf).not.toHaveBeenCalled();
  });

  it("konverter PDF mati: memakai preview sederhana dari file Word, dengan keterangan", async () => {
    api.getReportPdf.mockRejectedValue(new ApiError("off", 503));
    const user = await openTab();
    await user.click(previewButton());
    const frame = await screen.findByTitle("Report preview");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame).toHaveAttribute("srcdoc", expect.stringContaining("Isi DOCX"));
    expect(frame).not.toHaveAttribute("srcdoc", expect.stringContaining("https://luar.test"));
    expect(screen.getByText(/Simple preview/)).toBeInTheDocument();
    expect(api.downloadReportDocx).toHaveBeenCalledWith(4, undefined);
  });

  it("galat lain dari server tidak disamarkan jadi preview sederhana", async () => {
    api.getReportPdf.mockRejectedValue(new ApiError("The report preview could not be created.", 500));
    const user = await openTab();
    await user.click(previewButton());
    expect(await screen.findByText("The report preview could not be created.")).toBeInTheDocument();
    expect(api.downloadReportDocx).not.toHaveBeenCalled();
  });

  it("browser tanpa penampil PDF (HP) mendapat tombol Open PDF", async () => {
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { pdfViewerEnabled: false }));
    const user = await openTab();
    await user.click(previewButton());
    expect(await screen.findByRole("link", { name: "Open PDF" })).toHaveAttribute("href", "blob:report");
    expect(screen.queryByTitle("Report preview")).not.toBeInTheDocument();
  });

  it("Download Word menyimpan isian lalu mengunduh file dengan nama yang jelas", async () => {
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    const user = await openTab();
    await user.click(screen.getByRole("button", { name: "Download Word" }));
    await waitFor(() => expect(names).toEqual(["initial-report-vapt-e-commerce-20261120.docx"]));
    expect(order(api.saveReportForm)).toBeLessThan(order(api.downloadReportDocx));
    expect(api.getReportPdf).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("proyek tanpa asset hanya bisa report seluruh proyek", async () => {
    open("/projects/6/report");
    expect(await screen.findByRole("tab", { name: "One asset" })).toBeDisabled();
  });

  it("tanpa hak print menjelaskan sebabnya", async () => {
    open("/projects/4/report", "project_manager", { menu: "report", right: "can_print" });
    expect(await screen.findByText("You cannot generate reports")).toBeInTheDocument();
    expect(api.getReportForm).not.toHaveBeenCalled();
  });

  it("form gagal dimuat: galatnya tampil", async () => {
    api.getReportForm.mockRejectedValue(new ApiError("project not found", 404));
    open("/projects/4/report");
    expect(await screen.findByText("project not found")).toBeInTheDocument();
  });
});

describe("menu Reports", () => {
  const pick = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
    await user.click(await screen.findByRole("combobox", { name: "Project" }));
    await user.click(await screen.findByRole("option", { name }));
  };

  it("memilih proyek lalu mengisi form di halaman yang sama", async () => {
    const user = open("/reports");
    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(api.getReportForm).not.toHaveBeenCalled();
    await pick(user, /VAPT E-Commerce/);
    expect(await screen.findByLabelText("Version")).toHaveValue("1.0");
    expect(screen.getByTestId("url")).toHaveTextContent("?project=4");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("alamat dengan proyek langsung membuka form-nya", async () => {
    open("/reports?project=4");
    expect(await screen.findByLabelText("Project Manager")).toHaveValue("Budi Manajer");
  });

  it("ganti proyek: preview proyek sebelumnya hilang, juga yang baru selesai belakangan", async () => {
    let finish = (_: Blob) => {};
    api.getReportPdf.mockReturnValue(new Promise<Blob>((resolve) => { finish = resolve; }));
    const user = open("/reports?project=4");
    await screen.findByLabelText("Version");
    await user.click(previewButton());
    expect(await screen.findByText("Preparing the preview…")).toBeInTheDocument();
    await pick(user, /Proyek Lain/);
    expect(await screen.findByText("No preview yet")).toBeInTheDocument();
    finish(pdf);
    await screen.findByLabelText("Version");
    expect(screen.queryByTitle("Report preview")).not.toBeInTheDocument();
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
    api.listAllProjects.mockResolvedValue({ data: [project(7, "Proyek Draft", "Draft")] });
    open("/reports");
    expect(await screen.findByText("No reports yet")).toBeInTheDocument();
  });

  it("tanpa hak Projects menjelaskan sebabnya, bukan menampilkan galat server", async () => {
    open("/reports", "project_manager", { menu: "projects", right: "can_read" });
    expect(await screen.findByText("You do not have access to projects")).toBeInTheDocument();
    expect(api.listAllProjects).not.toHaveBeenCalled();
  });
});
