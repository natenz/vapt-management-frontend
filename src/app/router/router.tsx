import type { RouteObject } from "react-router";
import { createBrowserRouter, Navigate } from "react-router";
import { AuthLayout, DashboardLayout } from "@/app/layouts";
import { RequireAuth, RequireGuest } from "@/features/auth";
import { AccountPage } from "@/pages/account";
import { CalendarPage } from "@/pages/calendar";
import { CatalogPage } from "@/pages/catalog";
import { DashboardPage } from "@/pages/dashboard";
import { FindingFormPage } from "@/pages/finding-form";
import { LoginPage } from "@/pages/login";
import {
  ProjectAssetsTab,
  ProjectFindingsTab,
  ProjectLayout,
  ProjectScheduleTab,
  ProjectSummaryTab,
} from "@/pages/project-detail";
import { ProjectNewPage } from "@/pages/project-new";
import { ProjectsPage } from "@/pages/projects";
import { ReportPage, ReportsIndexPage } from "@/pages/reports";
import { ResourcesPage } from "@/pages/resources";
import { RolesPage, UsersPage } from "@/pages/users";
import { WORK_ROLES } from "@/shared/config/roles";

export const routes: RouteObject[] = [
  {
    element: (
      <RequireGuest>
        <AuthLayout />
      </RequireGuest>
    ),
    children: [{ path: "/login", element: <LoginPage /> }],
  },
  {
    element: (
      <RequireAuth>
        <DashboardLayout />
      </RequireAuth>
    ),
    children: [
      { path: "/dashboard", element: <DashboardPage /> },
      {
        path: "/projects",
        element: (
          <RequireAuth roles={WORK_ROLES}>
            <ProjectsPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/new",
        element: (
          <RequireAuth roles={["tech_lead"]}>
            <ProjectNewPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/:projectId",
        element: (
          <RequireAuth roles={WORK_ROLES}>
            <ProjectLayout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <ProjectSummaryTab /> },
          { path: "assets", element: <ProjectAssetsTab /> },
          { path: "schedule", element: <ProjectScheduleTab /> },
          { path: "findings", element: <ProjectFindingsTab /> },
          // Halaman report disusun di sini agar pages/project-detail tidak mengimpor pages/reports.
          { path: "report", element: <ReportPage /> },
        ],
      },
      {
        path: "/projects/:projectId/findings/new",
        element: (
          <RequireAuth roles={["pentester"]}>
            <FindingFormPage />
          </RequireAuth>
        ),
      },
      { path: "/findings", element: <Navigate to="/projects" replace /> },
      {
        path: "/resources",
        element: (
          <RequireAuth roles={["tech_lead"]}>
            <ResourcesPage />
          </RequireAuth>
        ),
      },
      {
        path: "/calendar",
        element: (
          <RequireAuth roles={["tech_lead", "project_manager", "pentester"]}>
            <CalendarPage />
          </RequireAuth>
        ),
      },
      {
        path: "/reports",
        element: (
          <RequireAuth roles={WORK_ROLES}>
            <ReportsIndexPage />
          </RequireAuth>
        ),
      },
      {
        path: "/catalog",
        element: (
          <RequireAuth roles={WORK_ROLES}>
            <CatalogPage />
          </RequireAuth>
        ),
      },
      {
        path: "/users",
        element: (
          <RequireAuth roles={["super_admin"]}>
            <UsersPage />
          </RequireAuth>
        ),
      },
      {
        path: "/roles",
        element: (
          <RequireAuth roles={["super_admin"]}>
            <RolesPage />
          </RequireAuth>
        ),
      },
      { path: "/account", element: <AccountPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/dashboard" replace /> },
];

export const router = createBrowserRouter(routes);
