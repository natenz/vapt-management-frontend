import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { Project } from "@/entities/project";
import { runningProjects } from "../../model/techlead-metrics";
import { RunningProjectsCard } from "./running-projects-card";

afterEach(cleanup);

const project = (id: number, status: string): Project =>
  ({ project_id: id, project_name: `Proyek ${id}`, client_name: "Telkom", start_date: "2026-12-01", end_date: "2026-12-31", status: { status_name: status } }) as Project;

describe("kolom Progress proyek berjalan", () => {
  it("menulis stage ke berapa dari berapa, tanpa persen", () => {
    render(
      <MemoryRouter>
        <RunningProjectsCard rows={runningProjects([project(1, "Remediasi"), project(2, "Scoping")], "2026-12-16")} isLoading={false} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Stage 6/10")).toBeInTheDocument();
    expect(screen.getByText("Stage 2/10")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Stage 6 of 10, time used 50%" })).toBeInTheDocument();
  });
});
