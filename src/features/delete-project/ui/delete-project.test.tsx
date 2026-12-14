import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteProject, type ProjectDetail } from "@/entities/project";
import { DeleteProject } from "./delete-project";

vi.mock("@/entities/project", async (load) => ({ ...(await load<typeof import("@/entities/project")>()), deleteProject: vi.fn() }));

const project = { project_id: 7, project_name: "Audit jaringan", client_name: "PT Contoh", project_code: "AJ" } as ProjectDetail;

function mount() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/projects/7"]}>
        <Routes>
          <Route path="/projects/:projectId" element={<DeleteProject project={project} />} />
          <Route path="/projects" element={<p>daftar proyek</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(deleteProject).mockReset();
});
afterEach(cleanup);

describe("Delete project", () => {
  it("bertanya dulu, menyebut apa yang ikut hilang; Cancel tidak menghapus apa pun", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Delete project" }));
    const dialog = within(screen.getByRole("dialog", { name: "Delete project?" }));
    expect(dialog.getByText("Audit jaringan")).toBeInTheDocument();
    expect(dialog.getByText(/assets, team assignments, findings, and evidence photos/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteProject).not.toHaveBeenCalled();
  });

  it("menghapus sesudah dikonfirmasi, lalu kembali ke daftar proyek", async () => {
    vi.mocked(deleteProject).mockResolvedValue(undefined);
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Delete project" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith(7));
    expect(await screen.findByText("daftar proyek")).toBeInTheDocument();
  });

  it("tetap di popup dengan pesan server kalau ditolak", async () => {
    vi.mocked(deleteProject).mockRejectedValue(new Error("you do not have permission to delete this project"));
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Delete project" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete project" }));
    expect(await screen.findByText("you do not have permission to delete this project")).toBeInTheDocument();
  });
});
