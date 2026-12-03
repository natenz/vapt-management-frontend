import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateProjectScope, type ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { EditProjectScope } from "./edit-project-scope";

vi.mock("@/entities/project", async (load) => ({ ...await load<typeof import("@/entities/project")>(), updateProjectScope: vi.fn() }));

const project = (status = "Assessment", extra: Partial<ProjectDetail> = {}): ProjectDetail => ({
  project_id: 7, project_name: "Audit jaringan", client_name: "Klien", pm_id: 3,
  total_mandays: 30, projected_mandays: 50,
  scope_notes: "Hanya staging", rules_of_engagement: "Surat izin No. 12", test_method: "grey_box",
  status: { status_process_id: 10, status_name: status }, resources: [], assets: [], mandays: [], stages: [], ...extra,
});

function mount(p: ProjectDetail, role = "project_manager", id = 3) {
  useSession.setState({ user: { sys_user_id: id, username: "qa", email: "qa@example.test", role_id: 3, role: { role_id: 3, role_name: role } } });
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  qc.setQueryData(["project", 7], p);
  render(<QueryClientProvider client={qc}><EditProjectScope project={p} /></QueryClientProvider>);
  return qc;
}
const open = () => fireEvent.click(screen.getByRole("button", { name: "Ubah ruang lingkup" }));

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); useSession.getState().clear(); });

describe("Ubah ruang lingkup dan otorisasi", () => {
  it("membuka dialog dengan isian yang sudah tersimpan", () => {
    mount(project());
    open();
    expect(screen.getByLabelText("Metode pengujian")).toHaveValue("grey_box");
    expect(screen.getByLabelText("Batasan ruang lingkup")).toHaveValue("Hanya staging");
    expect(screen.getByLabelText("Rules of engagement dan otorisasi")).toHaveValue("Surat izin No. 12");
  });

  it("memakai Black Box untuk proyek lama tanpa metode", () => {
    mount(project("Assessment", { test_method: undefined, scope_notes: undefined, rules_of_engagement: undefined }));
    open();
    expect(screen.getByLabelText("Metode pengujian")).toHaveValue("black_box");
    expect(screen.getByLabelText("Batasan ruang lingkup")).toHaveValue("");
  });

  it("menyimpan ketiga isian, memperbarui cache, lalu menutup dialog", async () => {
    vi.mocked(updateProjectScope).mockResolvedValue(project("Assessment", { rules_of_engagement: "Baru", test_method: "white_box" }));
    const qc = mount(project());
    open();
    fireEvent.change(screen.getByLabelText("Metode pengujian"), { target: { value: "white_box" } });
    fireEvent.change(screen.getByLabelText("Batasan ruang lingkup"), { target: { value: "Tanpa produksi" } });
    fireEvent.change(screen.getByLabelText("Rules of engagement dan otorisasi"), { target: { value: "Baru" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(updateProjectScope).toHaveBeenCalledWith(7, {
      test_method: "white_box", scope_notes: "Tanpa produksi", rules_of_engagement: "Baru",
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(qc.getQueryData(["project", 7])).toEqual(expect.objectContaining({ rules_of_engagement: "Baru", test_method: "white_box" }));
  });

  it("boleh mengosongkan isian (dikirim sebagai string kosong)", async () => {
    vi.mocked(updateProjectScope).mockResolvedValue(project("Assessment", { rules_of_engagement: "" }));
    mount(project());
    open();
    fireEvent.change(screen.getByLabelText("Rules of engagement dan otorisasi"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(updateProjectScope).toHaveBeenCalledWith(7, expect.objectContaining({ rules_of_engagement: "" })));
  });

  it("menolak teks lebih dari 5000 karakter sebelum mengirim", () => {
    mount(project());
    open();
    fireEvent.change(screen.getByLabelText("Rules of engagement dan otorisasi"), { target: { value: "a".repeat(5001) } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/5000/);
    expect(updateProjectScope).not.toHaveBeenCalled();
  });

  it("mempertahankan form dan isian ketika server menolak", async () => {
    vi.mocked(updateProjectScope).mockRejectedValue(new Error("Status proyek tidak mengizinkan perubahan"));
    mount(project());
    open();
    fireEvent.change(screen.getByLabelText("Rules of engagement dan otorisasi"), { target: { value: "Ditolak" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Status proyek tidak mengizinkan perubahan")).toBeInTheDocument();
    expect(screen.getByLabelText("Rules of engagement dan otorisasi")).toHaveValue("Ditolak");
  });

  it("kontrol hanya muncul bagi yang boleh mengubah di status itu", () => {
    mount(project("Assessment"), "tech_lead", 1);
    expect(screen.queryByRole("button", { name: "Ubah ruang lingkup" })).not.toBeInTheDocument();
    cleanup();
    mount(project("Done"), "project_manager", 3);
    expect(screen.queryByRole("button", { name: "Ubah ruang lingkup" })).not.toBeInTheDocument();
    cleanup();
    mount(project("Assessment"), "project_manager", 4);
    expect(screen.queryByRole("button", { name: "Ubah ruang lingkup" })).not.toBeInTheDocument();
    cleanup();
    mount(project("Assessment"), "pentester", 5);
    expect(screen.queryByRole("button", { name: "Ubah ruang lingkup" })).not.toBeInTheDocument();
  });

  it("tech lead boleh di Draft", () => {
    mount(project("Draft"), "tech_lead", 1);
    expect(screen.getByRole("button", { name: "Ubah ruang lingkup" })).toBeInTheDocument();
  });
});
