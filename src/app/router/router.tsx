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
  ProjectReportGate,
} from "@/pages/project-detail";
import { ProjectNewPage } from "@/pages/project-new";
import { ProjectsPage } from "@/pages/projects";
import { ReportPage, ReportsIndexPage } from "@/pages/reports";
import { ResourcesPage } from "@/pages/resources";
import { RolesPage, UsersPage } from "@/pages/users";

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
      {
        path: "/dashboard",
        element: (
          <RequireAuth menu="dashboard">
            <DashboardPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects",
        element: (
          <RequireAuth menu="projects">
            <ProjectsPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/new",
        element: (
          <RequireAuth menu="projects" action="can_create">
            <ProjectNewPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/:projectId",
        element: (
          <RequireAuth menu="projects">
            <ProjectLayout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <ProjectSummaryTab /> },
          {
            path: "assets",
            element: (
              <RequireAuth menu="assets">
                <ProjectAssetsTab />
              </RequireAuth>
            ),
          },
          {
            path: "schedule",
            element: (
              <RequireAuth menu="schedule">
                <ProjectScheduleTab />
              </RequireAuth>
            ),
          },
          {
            path: "findings",
            element: (
              <RequireAuth menu="findings">
                <ProjectFindingsTab />
              </RequireAuth>
            ),
          },
          // Halaman report disusun di sini agar pages/project-detail tidak mengimpor pages/reports.
          {
            path: "report",
            element: (
              <RequireAuth menu="report">
                <ProjectReportGate>
                  <ReportPage />
                </ProjectReportGate>
              </RequireAuth>
            ),
          },
        ],
      },
      {
        path: "/projects/:projectId/findings/new",
        element: (
          <RequireAuth menu="findings" action="can_create">
            <FindingFormPage />
          </RequireAuth>
        ),
      },
      { path: "/findings", element: <Navigate to="/projects" replace /> },
      {
        path: "/resources",
        element: (
          <RequireAuth menu="resources">
            <ResourcesPage />
          </RequireAuth>
        ),
      },
      {
        path: "/calendar",
        element: (
          <RequireAuth menu="calendar">
            <CalendarPage />
          </RequireAuth>
        ),
      },
      {
        path: "/reports",
        element: (
          <RequireAuth menu="reports">
            <ReportsIndexPage />
          </RequireAuth>
        ),
      },
      {
        path: "/catalog",
        element: (
          <RequireAuth menu="catalog">
            <CatalogPage />
          </RequireAuth>
        ),
      },
      {
        path: "/users",
        element: (
          <RequireAuth menu="users">
            <UsersPage />
          </RequireAuth>
        ),
      },
      {
        path: "/roles",
        element: (
          <RequireAuth menu="roles">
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
