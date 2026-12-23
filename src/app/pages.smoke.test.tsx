import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useSession } from "@/entities/session";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { routes } from "@/app/router";

// sys_user_id tiap role demo (urutan seed BE: super_admin, tech_lead, project_manager, pentester, technical_writer).
const ROLE_IDS: Record<string, number> = {
  super_admin: 1,
  tech_lead: 2,
  project_manager: 3,
  pentester: 4,
  technical_writer: 5,
};

// Hak tiap role per menu, disalin dari defaultGrants di internal/database/rbac.go (BE), kolomnya
// urut: super_admin, tech_lead, project_manager, pentester, technical_writer.
const GRANTS: Record<string, [string, string, string, string, string]> = {
  dashboard: ["R", "R", "R", "R", "R"],
  dashboard_exposure: ["", "R", "", "", ""],
  schedule: ["", "RCUD", "RCUD", "R", "R"],
  holidays: ["", "RCD", "R", "R", "R"],
  projects: ["", "RCUDA", "RU", "R", "R"],
  findings: ["", "RCUD", "R", "RCUDA", "RUA"],
  report: ["", "RCP", "RCAP", "RCUP", "RCUAP"],
  report_all: ["", "", "", "", "U"],
  resources: ["", "R", "", "", ""],
  calendar: ["", "R", "R", "R", ""],
  catalog: ["", "RCUDA", "R", "RC", "R"],
  users: ["RCUD", "", "", "", ""],
  roles: ["RU", "", "", "", ""],
};

function permissionsForRole(roleId: number): RoleMenuPermission[] {
  const idx = roleId - 1;
  return Object.entries(GRANTS).map(([menu_key, letters]) => {
    const letter = letters[idx] ?? "";
    return {
      menu_key,
      menu_name: menu_key,
      can_read: letter.includes("R"),
      can_create: letter.includes("C"),
      can_update: letter.includes("U"),
      can_delete: letter.includes("D"),
      can_approve: letter.includes("A"),
      can_print: letter.includes("P"),
    };
  });
}

const mockProject = {
  project_id: 1,
  project_name: "Project Test",
  client_name: "Client Test",
  total_mandays: 10,
  pm_id: 1,
  start_date: "2026-11-01",
  end_date: "2026-11-30",
  status_id: 1,
  status: { status_process_id: 1, status_name: "Scoping" },
  pm: { sys_user_id: 1, username: "pm", email: "pm@test.com", role_id: 3 },
  // Detail proyek dari API selalu membawa daftar ini (default skema).
  assets: [],
  mandays: [],
  resources: [],
  stages: [],
  projected_mandays: 0,
};

vi.mock("@/entities/project", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/project")>();
  return {
    ...actual,
    listProjects: async () => ({ data: [mockProject], meta: { page: 1, limit: 10, total: 1 } }),
    getProject: async () => mockProject,
    listStatuses: async () => [{ status_process_id: 1, status_name: "Scoping" }],
    listStatusLogs: async () => [],
    listResources: async () => [],
    listAssets: async () => [],
    listMandays: async () => [],
    changeProjectStatus: async () => mockProject,
    createProject: async () => mockProject,
    getWorkload: async () => ({}),
    getResourceLoad: async () => ({}),
  };
});

vi.mock("@/entities/finding", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/finding")>();
  return {
    ...actual,
    listFindings: async () => [],
    getReport: async () => ({
      generated_at: "2026-11-09T00:00:00Z",
      project: mockProject,
      assets: [],
      summary: { total_findings: 0, by_severity: {}, by_status: {} },
      findings: [],
    }),
    createFinding: async () => ({}),
  };
});

vi.mock("@/entities/report", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/report")>()),
  getReportForm: async () => ({
    form: {
      report_type: "Initial Report", version: "1.0", report_date: "2026-11-09",
      writer_name: "", consultants: [], pm_name: "", history: [],
      include_screenshots: true, include_closed: true, watermark: true, revision: 0,
    },
    project: { project_id: 1, project_name: "Project Test", client_name: "Klien" },
    assets: [],
  }),
  listReportParts: async () => [],
  getReportPdf: async () => new Blob(["%PDF"]),
}));

vi.mock("@/entities/catalog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/catalog")>();
  return {
    ...actual,
    listCatalog: async () => [],
    createCatalog: async () => ({}),
  };
});

vi.mock("@/entities/user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/user")>();
  return {
    ...actual,
    listUsers: async () => [],
    listRoles: async () => [],
    getRolePermissions: async (roleId: number) => permissionsForRole(roleId),
    listPermissionRoutes: async () => [],
  };
});

vi.mock("@/entities/calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/calendar")>()),
  getCalendar: async () => ({ from: "2026-12-01", to: "2026-12-31", holidays: [], people: [] }),
  listHolidays: async () => [],
  checkSchedule: async () => ({ workdays: 0, warnings: [] }),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe("Router Pages Smoke Tests", () => {
  let queryClient: QueryClient;

  const signInAs = (role: string) => {
    const roleId = ROLE_IDS[role] ?? 1;
    useSession.getState().setSession({
      access_token: "smoke-test-token",
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      user: {
        sys_user_id: 1,
        username: "smoke",
        email: "smoke@vapt.local",
        role_id: roleId,
        role: { role_id: roleId, role_name: role },
        profile: { user_id: 1, full_name: "Smoke User" },
        // Diisi backend sungguhan saat login/me (lihat shared/api/schemas.ts): disalin di sini juga.
        permissions: permissionsForRole(roleId),
      },
    });
  };

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    });
    signInAs("tech_lead");
  });

  const smokeTestRoutes = [
    { path: "/dashboard", label: "Dashboard" },
    { path: "/projects", label: "Projects" },
    { path: "/projects/new", label: "New Project" },
    { path: "/projects/1", label: "Project Detail" },
    { path: "/projects/1/assets", label: "Project Assets" },
    { path: "/projects/1/schedule", label: "Project Schedule" },
    { path: "/projects/1/findings", label: "Project Findings" },
    { path: "/projects/1/findings/new", label: "New Finding", role: "pentester" },
    { path: "/projects/1/report", label: "Project Report" },
    { path: "/resources", label: "Resources" },
    { path: "/calendar", label: "Calendar" },
    { path: "/calendar?tab=libur", label: "Calendar holidays" },
    { path: "/reports", label: "Reports Index" },
    { path: "/catalog", label: "Catalog" },
    { path: "/users", label: "Users", role: "super_admin" },
    { path: "/roles", label: "Roles", role: "super_admin" },
    { path: "/account", label: "Account" },
  ];

  it("merender halaman /login saat belum login", () => {
    useSession.getState().clear();
    const router = createMemoryRouter(routes, { initialEntries: ["/login"] });
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(container).toBeInTheDocument();
  });

  it("rute laporan tampil di dalam halaman proyek, satu judul saja", async () => {
    // Report baru dibuka mulai tahap Initial Report.
    mockProject.status.status_name = "Initial Report";
    onTestFinished(() => {
      mockProject.status.status_name = "Scoping";
    });
    const router = createMemoryRouter(routes, { initialEntries: ["/projects/1/report"] });
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { level: 2, name: "Report" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Project Test"]);
    expect(screen.getByRole("navigation", { name: "Project sections" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Preview" })).toBeInTheDocument();
  });

  it.each(["/projects", "/projects/new", "/projects/1", "/projects/1/report", "/resources", "/calendar", "/reports", "/catalog"])(
    "Super Admin tidak bisa membuka %s",
    async (path) => {
      signInAs("super_admin");
      const router = createMemoryRouter(routes, { initialEntries: [path] });
      render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
      expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
    },
  );

  for (const { path, label, role } of smokeTestRoutes) {
    it(`merender rute ${path} (${label}) tanpa crash`, async () => {
      if (role) signInAs(role);
      const router = createMemoryRouter(routes, { initialEntries: [path] });
      const { container } = render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
      expect(container).toBeInTheDocument();
    });
  }
});
