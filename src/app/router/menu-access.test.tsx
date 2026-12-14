import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { routes } from "./router";

vi.mock("@/pages/projects", () => ({ ProjectsPage: () => <p>halaman proyek</p> }));
vi.mock("@/pages/dashboard", () => ({ DashboardPage: () => <p>halaman dashboard</p> }));
vi.mock("@/pages/account", () => ({ AccountPage: () => <p>halaman akun</p> }));
vi.mock("@/pages/reports", () => ({ ReportPage: () => <p>halaman report</p>, ReportsIndexPage: () => <p>daftar report</p> }));
vi.mock("@/pages/project-detail", async () => {
  const { Outlet } = await import("react-router");
  return {
    ProjectLayout: Outlet,
    ProjectSummaryTab: () => <p>tab ringkasan</p>,
    ProjectAssetsTab: () => <p>tab aset</p>,
    ProjectScheduleTab: () => <p>tab jadwal</p>,
    ProjectFindingsTab: () => <p>tab temuan</p>,
    ProjectReportGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});
vi.mock("@/app/layouts", async () => {
  const { Outlet } = await import("react-router");
  return { AuthLayout: Outlet, DashboardLayout: Outlet };
});

function mount(path: string, withoutRead: string[] = []) {
  const user = sessionUserFor("tech_lead");
  useSession.setState({
    signedOut: false,
    token: "t",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    user: { ...user, permissions: user.permissions!.map((p) => (withoutRead.includes(p.menu_key) ? { ...p, can_read: false } : p)) },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("rute ikut hak read", () => {
  it("Dashboard terbuka kalau haknya ada", async () => {
    mount("/dashboard");
    expect(await screen.findByText("halaman dashboard")).toBeInTheDocument();
  });

  it("tanpa hak Dashboard, /dashboard dialihkan ke menu pertama yang boleh", async () => {
    const router = mount("/dashboard", ["dashboard"]);
    expect(await screen.findByText("halaman proyek")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/projects");
  });

  it("tanpa hak menu mana pun, jatuh ke My Account", async () => {
    mount("/dashboard", ["dashboard", "projects", "resources", "calendar", "catalog", "report"]);
    expect(await screen.findByText("halaman akun")).toBeInTheDocument();
  });

  it.each([
    ["assets", "tab aset"],
    ["schedule", "tab jadwal"],
    ["findings", "tab temuan"],
    ["report", "halaman report"],
  ])("tab %s tidak bisa dibuka lewat alamat tanpa hak read", async (menu, text) => {
    mount(`/projects/7/${menu}`, [menu]);
    expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });
});
