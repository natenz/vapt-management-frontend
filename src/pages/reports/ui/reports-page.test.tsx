import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ProjectReport } from "@/entities/finding";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";

const downloadReportDocx = vi.hoisted(() => vi.fn(() => Promise.resolve(new Blob())));

vi.mock("docx-preview", () => ({
  renderAsync: async (_file: Blob, container: HTMLElement) => {
    container.textContent = "Isi DOCX";
  },
}));

const report = {
  generated_at: "2026-11-09T00:00:00Z",
  project: { project_id: 4, project_name: "VAPT E-Commerce", client_name: "X", total_mandays: 13, pm_id: 1, start_date: "2026-10-01", end_date: "2026-10-30" },
  assets: [
    { assets_id: 6, asset_name: "Storefront", asset_type: "web", mandays: 8, project_id: 4, domain: "shop.x.id" },
    { assets_id: 7, asset_name: "Checkout API", asset_type: "api", mandays: 5, project_id: 4 },
    { assets_id: 8, asset_name: "Asset Kosong", asset_type: "web", mandays: 1, project_id: 4 },
  ],
  summary: { total_findings: 4, by_severity: { Critical: 1, High: 2, Low: 1 }, by_status: {} },
  findings: [
    {
      vulna_id: 1, finding_code: "EC-H-001", custom_title: "SQLi login", severity: "High", status: "open", pentester_id: 1, project_id: 4, asset_id: 6,
      cvss_base_score: 8.1, endpoint: "POST /login", app_name: "Storefront Web", description: "Username masuk ke query tanpa disaring.",
      evidences: [{ evidence_id: 9, file_name: "sqli.png" }],
    },
    { vulna_id: 2, finding_code: "EC-H-002", custom_title: "Weak JWT", severity: "High", status: "closed_with_note", pentester_id: 1, project_id: 4, asset_id: 7, cvss_base_score: 7.4 },
    { vulna_id: 3, finding_code: "EC-L-001", custom_title: "Verbose errors", severity: "Low", status: "closed", pentester_id: 1, project_id: 4, asset_id: 7 },
    { vulna_id: 4, finding_code: "EC-C-001", custom_title: "Upload tanpa validasi", severity: "Critical", status: "open", pentester_id: 1, project_id: 4, asset_id: 6, cvss_base_score: 9.8 },
  ],
} as unknown as ProjectReport;

vi.mock("@/entities/finding", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/finding")>();
  return {
    ...actual,
    getReport: async () => report,
    downloadReportDocx,
  };
});

vi.mock("@/entities/project", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/project")>();
  return {
    ...actual,
    listProjects: async () => ({
      data: [
        {
          project_id: 7,
          project_name: "Project Draft",
          client_name: "Klien Draft",
          start_date: "2026-10-01",
          end_date: "2026-10-30",
          status: { status_process_id: 1, status_name: "Draft" },
        },
        {
          project_id: 4,
          project_name: "VAPT E-Commerce",
          client_name: "Klien Telkom",
          start_date: "2026-10-01",
          end_date: "2026-10-30",
          status: { status_process_id: 6, status_name: "Initial Report" },
        },
        {
          project_id: 5,
          project_name: "Project Scoping",
          client_name: "Klien Awal",
          start_date: "2026-10-01",
          end_date: "2026-10-30",
          status: { status_process_id: 2, status_name: "Scoping" },
        },
        {
          project_id: 6,
          project_name: "Project Done",
          client_name: "Klien Selesai",
          start_date: "2026-10-01",
          end_date: "2026-10-30",
          status: { status_process_id: 10, status_name: "Done" },
        },
      ],
      meta: { page: 1, limit: 100, total: 4 },
    }),
  };
});

async function renderReport(off: "can_print"[] = []) {
  useSession.setState({ token: "token", user: withoutRights(sessionUserFor("project_manager", 1), "report", ...off) });
  const { ReportPage } = await import("./reports-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/projects/4/report"]}>
        <Routes><Route path="/projects/:projectId/report" element={<ReportPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rowTexts = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").slice(0, -1).map((cell) => cell.textContent));

// jsdom tidak punya dua API ini; Tabs memakainya untuk chevron dan auto-scroll chip.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

describe("ReportPage", () => {
  it("tanpa hak print tidak ada pratinjau atau unduhan DOCX", async () => {
    await renderReport(["can_print"]);
    await screen.findByRole("table", { name: "Project findings" });
    expect(screen.queryByRole("button", { name: /Download/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /preview/i })).not.toBeInTheDocument();
  });

  it("menampilkan temuan sebagai tabel, urut dari yang paling parah, tanpa membuka detailnya", async () => {
    await renderReport();
    const table = await screen.findByRole("table", { name: "Project findings" });

    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Code", "Finding", "Asset", "Severity", "CVSS", "Status", "Details",
    ]);
    expect(rowTexts(table)).toEqual([
      ["EC-C-001", "Upload tanpa validasi", "Storefront", "Critical", "9.8", "Open"],
      ["EC-H-001", "SQLi login", "Storefront", "High", "8.1", "Open"],
      ["EC-H-002", "Weak JWT", "Checkout API", "High", "7.4", "Closed with note"],
      ["EC-L-001", "Verbose errors", "Checkout API", "Low", "-", "Closed"],
    ]);
    expect(within(table).getByText("Critical")).toHaveClass("bg-sev-critical", "text-sev-critical-on");
    expect(screen.queryByText("Username masuk ke query tanpa disaring.")).not.toBeInTheDocument();
  });

  it("tombol Details membuka modal berisi detail temuan; fokus kembali setelah ditutup", async () => {
    const user = userEvent.setup();
    await renderReport();
    const button = await screen.findByRole("button", { name: "Details of SQLi login" });
    await user.click(button);

    const dialog = screen.getByRole("dialog", { name: "SQLi login" });
    // Tinggi tetap, supaya modal tidak loncat saat pindah tab.
    expect(dialog).toHaveClass("h-[min(42rem,90dvh)]");
    expect(within(dialog).getByText("EC-H-001 · Storefront · POST /login")).toBeInTheDocument();
    expect(within(dialog).getByText("High")).toBeInTheDocument();
    expect(within(dialog).getByText("CVSS 8.1 (High)")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: "Description" }));
    expect(within(dialog).getByText("Username masuk ke query tanpa disaring.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: "Evidence" }));
    expect(within(dialog).getByText("sqli.png")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("klik baris juga membuka detail temuannya", async () => {
    const user = userEvent.setup();
    await renderReport();
    await user.click(await screen.findByText("Weak JWT"));
    expect(screen.getByRole("dialog", { name: "Weak JWT" })).toBeInTheDocument();
  });

  it("dua tab: Report Proyek (semua findings) dan Report per Asset (dikelompokkan, asset kosong tetap tampil)", async () => {
    const user = userEvent.setup();
    const { ReportPage } = await import("./reports-page");
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/projects/4/report"]}>
          <Routes><Route path="/projects/:projectId/report" element={<ReportPage />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("SQLi login")).toBeInTheDocument();
    expect(screen.getAllByText(/Weak JWT|Verbose errors|SQLi login/)).toHaveLength(3);
    expect(screen.getByText("Upload tanpa validasi")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Report per Asset/ }));
    const checkout = await screen.findByRole("region", { name: "Asset report Checkout API" });
    expect(within(checkout).getAllByText(/Weak JWT|Verbose errors/)).toHaveLength(2);
    expect(within(checkout).queryByText("SQLi login")).toBeNull();
    // Di dalam kartu asset kolom Asset tidak perlu.
    const assetTable = within(checkout).getByRole("table", { name: "Findings of Checkout API" });
    expect(within(assetTable).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Code", "Finding", "Severity", "CVSS", "Status", "Details",
    ]);
    const kosong = screen.getByRole("region", { name: "Asset report Asset Kosong" });
    expect(within(kosong).getByText("No findings on this asset.")).toBeInTheDocument();
  });

  it("membuka pratinjau DOCX proyek dan asset yang dipilih", async () => {
    const user = userEvent.setup();
    const { ReportPage } = await import("./reports-page");
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/projects/4/report"]}>
          <Routes><Route path="/projects/:projectId/report" element={<ReportPage />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const trigger = await screen.findByRole("button", { name: "Report preview" });
    await user.click(trigger);
    const projectPreview = screen.getByRole("dialog", { name: "Report preview" });
    expect(within(projectPreview).getByText("VAPT E-Commerce")).toBeInTheDocument();
    expect(await within(projectPreview).findByTitle("Report document")).toHaveAttribute("sandbox", "");
    expect(downloadReportDocx).toHaveBeenLastCalledWith(4, undefined, expect.any(AbortSignal));

    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    await user.click(screen.getByRole("tab", { name: /Report per Asset/ }));
    const asset = screen.getByRole("region", { name: "Asset report Checkout API" });
    await user.click(within(asset).getByRole("button", { name: "Asset report preview" }));
    const assetPreview = screen.getByRole("dialog", { name: "Report preview" });
    expect(within(assetPreview).getByText("Checkout API")).toBeInTheDocument();
    expect(await within(assetPreview).findByTitle("Report document")).toHaveAttribute("srcdoc", expect.stringContaining("Isi DOCX"));
    expect(downloadReportDocx).toHaveBeenLastCalledWith(4, 7, expect.any(AbortSignal));
  });
});

describe("ReportsIndexPage", () => {
  it("tanpa hak Projects menjelaskan sebabnya, bukan menampilkan galat server", async () => {
    useSession.setState({ token: "token", user: withoutRights(sessionUserFor("project_manager", 1), "projects", "can_read") });
    const { ReportsIndexPage } = await import("./reports-page");
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ReportsIndexPage /></MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("You do not have access to projects")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("menampilkan judul Reports tanpa deskripsi untuk Project Manager", async () => {
    useSession.setState({
      token: "token",
      user: sessionUserFor("project_manager", 1),
    });
    const { ReportsIndexPage } = await import("./reports-page");
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ReportsIndexPage /></MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(screen.queryByText("Projects you can open.")).not.toBeInTheDocument();
  });

  it("merender tabel proyek siap report beserta toolbar dan aksinya", async () => {
    useSession.setState({
      token: "token",
      user: sessionUserFor("technical_writer", 8),
    });
    const { ReportsIndexPage } = await import("./reports-page");
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <ReportsIndexPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("VAPT E-Commerce")).toBeInTheDocument();
    expect(screen.getByText("Klien Telkom")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Open Report" })).toHaveLength(4);
    expect(screen.getAllByRole("link", { name: "Open Report" }).find((link) => link.getAttribute("href") === "/projects/4/report")).toBeInTheDocument();
    expect(screen.getByText("4 reports")).toBeInTheDocument();
    expect(screen.getByText("Project Draft")).toBeInTheDocument();
    expect(screen.getByText("Project Scoping")).toBeInTheDocument();
    expect(screen.getByText("Project Done")).toBeInTheDocument();
  });
});
