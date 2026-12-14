import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { ProjectReportGate } from "./project-report-gate";

let stage = "Assessment";
vi.mock("@/entities/project", async (load) => ({
  ...(await load<typeof import("@/entities/project")>()),
  getProject: async () => ({ project_id: 7, pm_id: 3, status: { status_process_id: 1, status_name: stage } }),
}));

function mount(role: BuiltInRole, at: string) {
  stage = at;
  useSession.setState({ user: sessionUserFor(role, 3) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/projects/7/report"]}>
        <Routes>
          <Route
            path="/projects/:projectId/report"
            element={
              <ProjectReportGate>
                <p>isi report</p>
              </ProjectReportGate>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

describe("ProjectReportGate", () => {
  it.each(["tech_lead", "project_manager", "pentester"] as const)("%s: report belum bisa dibuka lewat alamat sebelum Initial Report", async (role) => {
    mount(role, "Assessment");
    expect(await screen.findByText("The report is not open yet")).toBeInTheDocument();
    expect(screen.queryByText("isi report")).not.toBeInTheDocument();
  });

  it("terbuka mulai tahap Initial Report", async () => {
    mount("tech_lead", "Initial Report");
    expect(await screen.findByText("isi report")).toBeInTheDocument();
  });

  it("technical writer, sebagai reviewer, membukanya sejak awal", async () => {
    mount("technical_writer", "Draft");
    expect(await screen.findByText("isi report")).toBeInTheDocument();
  });
});
