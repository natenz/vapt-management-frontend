import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateProjectMandays, type ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { EditProjectMandays } from "./edit-project-mandays";

vi.mock("@/entities/project", async (load) => ({ ...await load<typeof import("@/entities/project")>(), updateProjectMandays: vi.fn() }));
const project: ProjectDetail = {
  project_id: 7, project_name: "Audit jaringan", client_name: "Client", pm_id: 3,
  total_mandays: 30, projected_mandays: 50,
  status: { status_process_id: 10, status_name: "Done" }, resources: [], assets: [], mandays: [], stages: [],
};
function mount(role: BuiltInRole = "project_manager", id = 3, status = "Done") {
  useSession.setState({ user: sessionUserFor(role, id) });
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const shown = { ...project, status: { status_process_id: 10, status_name: status } };
  qc.setQueryData(["project", 7], shown);
  render(<QueryClientProvider client={qc}><EditProjectMandays project={shown} /></QueryClientProvider>);
  return qc;
}
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); useSession.getState().clear(); });

describe("Edit project mandays", () => {
  it("PM mengubah jatah di Done dan memperbarui cache tanpa mengganti total asset", async () => {
    vi.mocked(updateProjectMandays).mockResolvedValue({ ...project, projected_mandays: 75.5 });
    const qc = mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit project mandays" }));
    expect(screen.getByLabelText("Project mandays")).toHaveValue(50);
    fireEvent.change(screen.getByLabelText("Project mandays"), { target: { value: "75.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save mandays" }));
    await waitFor(() => expect(updateProjectMandays).toHaveBeenCalledWith(7, 75.5));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(qc.getQueryData(["project", 7])).toEqual(expect.objectContaining({ projected_mandays: 75.5, total_mandays: 30 }));
  });
  it.each(["", "20", "40.123"])("menolak isian %s sebelum mengirim perubahan", (value) => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit project mandays" }));
    fireEvent.change(screen.getByLabelText("Project mandays"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Save mandays" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Enter mandays|Project mandays must be at least/);
    expect(updateProjectMandays).not.toHaveBeenCalled();
  });
  it.each(["pentester", "technical_writer", "tech_lead", "super_admin"] as const)("%s tidak mendapat kontrol edit PM", (role) => {
    mount(role);
    expect(screen.queryByRole("button", { name: "Edit project mandays" })).not.toBeInTheDocument();
  });
  it("role lain yang boleh mengubah proyek mendapat tombolnya di Draft dan Scoping saja", () => {
    mount("tech_lead", 9, "Scoping");
    expect(screen.getByRole("button", { name: "Edit project mandays" })).toBeInTheDocument();
    cleanup();
    mount("tech_lead", 9, "Assessment");
    expect(screen.queryByRole("button", { name: "Edit project mandays" })).not.toBeInTheDocument();
  });
  it("PM lain tidak mendapat kontrol edit", () => {
    mount("project_manager", 4);
    expect(screen.queryByRole("button", { name: "Edit project mandays" })).not.toBeInTheDocument();
  });
  it("mempertahankan form dan nilai isian ketika server menolak", async () => {
    vi.mocked(updateProjectMandays).mockRejectedValue(new Error("Akses ditolak"));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit project mandays" }));
    fireEvent.change(screen.getByLabelText("Project mandays"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save mandays" }));
    expect(await screen.findByText("Akses ditolak")).toBeInTheDocument();
    expect(screen.getByLabelText("Project mandays")).toHaveValue(70);
  });
});
