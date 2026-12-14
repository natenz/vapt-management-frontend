import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import { stageIndexForStatus, statusBetween } from "@/entities/project";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";

const p = (id: number, name: string, status: string) => ({
  project_id: id,
  project_name: name,
  client_name: "Client",
  total_mandays: 5,
  pm_id: 1,
  end_date: "2099-12-31",
  status: { status_process_id: id, status_name: status },
});

// BE sudah menyaring proyek per role (access.go roleStatuses); mock mewakili jawaban BE.
const projectsResponse = {
  data: [p(1, "Proyek Uji", "Assessment"), p(4, "Proyek Remediasi", "Remediasi"), p(2, "Proyek Report", "Initial Report")],
  meta: { page: 1, limit: 100, total: 3 },
};
const api = vi.hoisted(() => ({
  getReport: vi.fn(),
  projectsRequested: vi.fn(),
  listUsers: vi.fn(async (): Promise<unknown[]> => [
    { sys_user_id: 5, username: "pentester.budi", role: { role_name: "pentester" }, profile: { full_name: "Budi Santoso" } },
    { sys_user_id: 3, username: "pm.andi", role: { role_name: "project_manager" }, profile: { full_name: "Andi PM" } },
  ]),
  getExposure: vi.fn(async () => ({
    total: 7,
    by_severity: { High: 7 },
    projects: [{ project_id: 1, project_name: "Proyek Uji", client_name: "PT Uji", critical: 0, high: 7, open: 7 }],
  })),
}));

vi.mock("@/entities/project", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/project")>()),
  listProjects: async () => projectsResponse,
  listAllProjects: async () => {
    api.projectsRequested();
    return projectsResponse;
  },
  listActiveProjectDetails: async () => [],
  getProject: async (id: number) => ({
    ...projectsResponse.data.find((x) => x.project_id === id)!,
    assets: [],
    resources: [],
    stages: [],
    mandays: [],
  }),
  listStatuses: async () => [],
  listStatusLogs: async (id: number) => [
    { status_process_log_id: id, status_name: "Assessment", status_create_at: "2026-11-18T08:00:00Z" },
  ],
  getResourceLoad: async () => ({
    5: { mandays: 22, projects: [] },
  }),
}));

vi.mock("@/entities/user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/user")>()),
  listUsers: api.listUsers,
  listRoles: async () =>
    ["super_admin", "tech_lead", "project_manager", "pentester", "technical_writer"].map((role_name, i) => ({
      role_id: i + 1,
      role_name,
    })),
}));

vi.mock("@/entities/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/catalog")>()),
  listCatalog: async () => [
    { vulna_id: 7, title: "Stored XSS", severity: "High", status: "pending" },
    { vulna_id: 9, title: "IDOR profil", severity: "Medium", status: "pending" },
  ],
}));

// SVAR Gantt butuh layout & ResizeObserver yang tidak ada di jsdom; widget diganti stub ringan
vi.mock("@/widgets/project-timeline", () => ({
  ProjectTimeline: ({ projects }: { projects: { project_id: number }[] }) => (
    <div data-testid="project-timeline">{projects.length} proyek</div>
  ),
}));

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  listFindings: async () => [],
  getReport: api.getReport,
  getExposure: api.getExposure,
}));

async function mount(role: string, withoutRead: string[] = []) {
  const user = sessionUserFor(role as BuiltInRole, 4);
  useSession.setState({
    token: "t",
    user: { ...user, username: "u", permissions: user.permissions!.map((p) => (withoutRead.includes(p.menu_key) ? { ...p, can_read: false } : p)) },
  });
  const { DashboardPage } = await import("./dashboard-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><DashboardPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("DashboardPage", () => {
  it("pentester: proyek berjalan milik akun, timeline proyek, tanpa Prioritas Kerja", async () => {
    await mount("pentester");
    expect(await screen.findByRole("region", { name: "Pentester Work Summary" })).toBeInTheDocument();
    expect(screen.getByText("Findings - Open status")).toBeInTheDocument();
    const running = screen.getByRole("region", { name: "Running Projects & Progress" });
    expect(await within(running).findByText("Proyek Uji")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Work Priority" })).not.toBeInTheDocument();
    for (const name of ["My Project Timeline", "New Projects", "Ready for Retest", "My Findings"]) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole("region", { name: "My Timeline" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your turn" })).not.toBeInTheDocument();
  });

  it("tech lead: menampilkan ringkasan operasional (KPI Proyek Berjalan & Usulan Catalog) serta tabel proyek berjalan", async () => {
    await mount("tech_lead");
    const summarySec = await screen.findByRole("region", { name: "Tech Lead Operations Summary" });
    expect(summarySec).toBeInTheDocument();
    expect(within(summarySec).getByRole("link", { name: /Review/ })).toHaveAttribute("href", "/catalog");
    expect(within(summarySec).queryByText("Team Mandays")).not.toBeInTheDocument();

    const projectsSec = screen.getByRole("region", { name: "Running Projects & Progress" });
    expect(within(projectsSec).getByText("Proyek Uji")).toBeInTheDocument();
    expect(within(projectsSec).getByText("Proyek Remediasi")).toBeInTheDocument();

    const completedSec = screen.getByRole("region", { name: "Completed Projects" });
    expect(within(completedSec).getByText("No completed projects yet.")).toBeInTheDocument();
    expect(within(completedSec).getByRole("link", { name: "Open all projects" })).toHaveAttribute("href", "/projects");

    expect(screen.queryByRole("region", { name: "Weekly Pentester Assignments" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pentester Mandays" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Vulnerability Catalog Approvals" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "New Project Slot Planner" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your turn" })).not.toBeInTheDocument();

    // CTA Linimasa Tim dihapus dari dashboard Tech Lead
    expect(screen.queryByRole("link", { name: "Linimasa Tim" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create Project Template" })).toHaveAttribute("href", "/projects/new");

    // Exposure vulnerability dari GET /dashboard/exposure
    const severitySec = screen.getByRole("region", { name: "Open Findings by Severity" });
    expect((await within(severitySec).findAllByText("7")).length).toBeGreaterThanOrEqual(1);
    expect(api.getExposure).toHaveBeenCalled();
  });

  it("tech lead: dashboard tidak meminta daftar user, yang ditolak server tanpa hak mengubah proyek", async () => {
    api.listUsers.mockClear();
    await mount("tech_lead");
    await screen.findByRole("region", { name: "Tech Lead Operations Summary" });
    expect(api.listUsers).not.toHaveBeenCalled();
  });

  it("tombol dan kartu tech lead mengikuti hak, bukan nama role", async () => {
    await mount("tech_lead");
    const off = withoutRights(withoutRights(useSession.getState().user!, "projects", "can_create"), "catalog", "can_read");
    useSession.setState({ user: off });
    const summary = await screen.findByRole("region", { name: "Tech Lead Operations Summary" });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Create Project Template" })).not.toBeInTheDocument());
    expect(within(summary).queryByText("Catalog Proposals")).not.toBeInTheDocument();
  });

  it("project manager tanpa centang Reports page tidak mendapat tombol Report", async () => {
    await mount("project_manager", ["reports"]);
    await screen.findByRole("region", { name: "Project Manager Overview" });
    expect(screen.queryByRole("link", { name: /^Report$/ })).not.toBeInTheDocument();
  });

  it("tanpa hak membuka Projects, dashboard tidak meminta data proyek", async () => {
    api.projectsRequested.mockClear();
    await mount("pentester", ["projects"]);
    expect(await screen.findByText("You do not have access to projects")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My Projects" })).not.toBeInTheDocument();
    expect(api.projectsRequested).not.toHaveBeenCalled();
  });

  it("tech lead tanpa hak exposure: kartunya tidak ada dan endpoint tidak dipanggil", async () => {
    api.getExposure.mockClear();
    await mount("tech_lead", ["dashboard_exposure"]);
    await screen.findByRole("region", { name: "Tech Lead Operations Summary" });
    expect(screen.queryByRole("region", { name: "Open Findings by Severity" })).not.toBeInTheDocument();
    expect(api.getExposure).not.toHaveBeenCalled();
  });

  it("role selain tech lead tidak memanggil endpoint exposure", async () => {
    api.getExposure.mockClear();
    await mount("pentester");
    await screen.findByRole("region", { name: "Pentester Work Summary" });
    expect(api.getExposure).not.toHaveBeenCalled();
  });

  it("role lain tidak melihat kotak ringkasan Tech Lead", async () => {
    await mount("pentester");
    await screen.findByRole("region", { name: "Pentester Work Summary" });
    expect(screen.queryByRole("region", { name: "Tech Lead Operations Summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Vulnerability Catalog Approvals" })).not.toBeInTheDocument();
  });

  it("tech writer: Initial Report di atas pembuatan report dan membuka halaman report", async () => {
    api.getReport.mockReset();
    api.getReport.mockImplementation(async (id: number) => ({
      generated_at: "",
      project: projectsResponse.data.find((x) => x.project_id === id)!,
      assets: [],
      summary: { total_findings: 1 },
      findings: [{ vulna_id: id, custom_title: `Findings ${id}`, severity: "High", status: "open", evidences: [] }],
    }));
    await mount("technical_writer");
    expect(await screen.findByRole("region", { name: "Technical Writer Work Summary" })).toBeInTheDocument();
    const queue = screen.getByRole("region", { name: "Report Writing" });
    const rows = await within(queue).findAllByRole("row");
    expect(within(rows[1]!).getByRole("link", { name: /Proyek Report/ })).toHaveAttribute("href", "/projects/2/report");
    expect(within(rows[1]!).getByText("Proofread findings and draft the Initial Report")).toBeInTheDocument();
    expect(within(queue).getAllByText("Waiting for another role")).toHaveLength(2);
    expect(screen.getByRole("region", { name: "My Timeline" })).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Technical Writer Work Summary" });
    expect(within(summary).getByText("Total Findings")).toBeInTheDocument();
    for (const label of ["Nearest Deadlines", "Findings Dilaporkan", "Findings Belum Lengkap"]) {
      expect(within(summary).queryByText(label)).not.toBeInTheDocument();
    }
    for (const name of ["Findings Volume", "Findings Completeness"]) {
      expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
    }
  });

  it("project manager: 2 KPI, Proyek Berjalan selebar penuh tanpa Perlu Tindakan Anda, kartu lain tidak ada", async () => {
    api.getReport.mockReset();
    api.getReport.mockImplementation(async (id: number) => ({
      generated_at: "",
      project: projectsResponse.data.find((x) => x.project_id === id)!,
      assets: [],
      summary: { total_findings: 1 },
      findings: [{ vulna_id: id, custom_title: `Findings ${id}`, severity: "High", status: "open" }],
    }));
    await mount("project_manager");
    const summary = await screen.findByRole("region", { name: "Project Manager Overview" });
    // "Projects" muncul dua kali: judul tile dan satuan angkanya.
    for (const label of ["Projects", "Total Findings"]) {
      expect(within(summary).getAllByText(label)[0]).toBeInTheDocument();
    }
    expect(within(summary).queryByText("Schedule Issues")).not.toBeInTheDocument();
    expect(within(summary).queryByText("Open Findings")).not.toBeInTheDocument();
    expect(within(summary).queryByText("Assessment Preparation")).not.toBeInTheDocument();

    expect(screen.getByRole("region", { name: "Running Projects & Progress" })).toBeInTheDocument();
    // Tabel "Needs your action" sudah dihapus dari dashboard PM
    expect(screen.queryByRole("region", { name: "Needs your action" })).not.toBeInTheDocument();

    for (const name of ["Assessment Readiness", "Remediation Progress", "My Timeline"]) {
      expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: /^Report$/ })).toHaveAttribute("href", "/reports");
  });

  it("super admin: hanya ringkasan akun dan role, tanpa data proyek", async () => {
    api.projectsRequested.mockClear();
    api.getReport.mockReset();
    api.getExposure.mockClear();
    api.listUsers.mockResolvedValueOnce([
      { sys_user_id: 1, username: "root", role: { role_name: "super_admin" } },
      {
        sys_user_id: 5,
        username: "dimas",
        role: { role_name: "pentester" },
        roles: [{ role_name: "pentester" }, { role_name: "technical_writer" }],
      },
    ]);
    await mount("super_admin");

    const summary = await screen.findByRole("region", { name: "Account Summary" });
    const tile = (name: string) => within(within(summary).getByRole("heading", { name }).closest("article")!);
    expect(await tile("Users").findByText("02")).toBeInTheDocument();
    expect(await tile("Roles").findByText("05")).toBeInTheDocument();
    expect(tile("With 2+ Roles").getByText("01")).toBeInTheDocument();

    const byRole = screen.getByRole("region", { name: "Users by role" });
    await waitFor(() =>
      expect(within(byRole).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "Superadmin1",
        "Tech Lead0",
        "Project Manager0",
        "Pentester1",
        "Tech Writer1",
      ]),
    );

    expect(screen.getByRole("link", { name: "Add User" })).toHaveAttribute("href", "/users");
    expect(screen.queryByRole("link", { name: /Create Project/ })).not.toBeInTheDocument();
    expect(api.projectsRequested).not.toHaveBeenCalled();
    expect(api.getReport).not.toHaveBeenCalled();
    expect(api.getExposure).not.toHaveBeenCalled();
  });
});

describe("stageIndexForStatus", () => {
  it("Scoping..Final Presentation = stage timeline; Draft belum kickoff; Planning sudah tidak ada", () => {
    expect(stageIndexForStatus("Draft")).toBe(-1);
    expect(stageIndexForStatus("Planning")).toBe(-1);
    expect(stageIndexForStatus("Scoping")).toBe(0);
    expect(stageIndexForStatus("Remediasi")).toBe(4);
    expect(stageIndexForStatus("Final Presentation")).toBe(7);
    expect(stageIndexForStatus("Done")).toBe(8);
    expect(statusBetween("Retesting", "Initial Report", "Done")).toBe(true);
    expect(statusBetween("Analysis", "Initial Report", "Done")).toBe(false);
  });
});
