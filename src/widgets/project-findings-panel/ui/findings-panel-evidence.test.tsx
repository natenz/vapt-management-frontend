import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteEvidence, listFindings, updateFinding, uploadEvidence, type Evidence, type Finding } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { ApiError } from "@/shared/api";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { FindingsPanel } from "./findings-panel";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  updateFinding: vi.fn(),
  uploadEvidence: vi.fn(),
  deleteEvidence: vi.fn(),
  listFindings: vi.fn(),
}));
vi.mock("@/shared/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/api")>()),
  apiBlobRequest: vi.fn(() => Promise.resolve(new Blob(["x"], { type: "image/png" }))),
}));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const photo = (id: number, uploadedBy: number) =>
  ({ evidence_id: id, file_name: `bukti-${id}.png`, s3_bucket: "local", s3_key: `k${id}`, uploaded_by: uploadedBy }) as Evidence;
// Pentester 5 pemilik temuannya; foto 11 ia unggah sendiri, foto 12 diunggah rekan (pentester 9).
const finding = {
  vulna_id: 1, project_id: 42, asset_id: 8, pentester_id: 5, finding_code: "P42-L-001", custom_title: "Missing Security Headers",
  severity: "Low", status: "open", endpoint: "GET /", description: "x", evidences: [photo(11, 5), photo(12, 9)],
} as Finding;

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(listFindings).mockResolvedValue([finding]);
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
  vi.mocked(uploadEvidence).mockResolvedValue({} as Evidence);
  vi.mocked(deleteEvidence).mockResolvedValue(undefined as Awaited<ReturnType<typeof deleteEvidence>>);
});
afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

const png = (name = "baru.png") => new File([new Uint8Array(2048)], name, { type: "image/png" });

function mount(role: BuiltInRole, sysUserId: number) {
  useSession.setState({ user: sessionUserFor(role, sysUserId) });
  const project: ProjectDetail = {
    project_id: 42, project_name: "Portal pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    status: { status_process_id: 1, status_name: "Assessment" },
    assets: [{ assets_id: 8, asset_name: "Portal", asset_type: "web", mandays: 10, project_id: 42 }],
    mandays: [{ mandays_id: 1, asset_id: 8, pentester_id: 5, allocated_mandays: 10 }], resources: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 42], [finding]);
  client.setQueryData(["catalog", "approved"], []);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

async function openDetail(role: BuiltInRole, sysUserId: number) {
  const user = mount(role, sysUserId);
  await user.click(screen.getByText("Missing Security Headers"));
  return { user, detail: screen.getByRole("dialog", { name: "Missing Security Headers" }) };
}

async function openEdit(role: BuiltInRole, sysUserId: number) {
  const { user, detail } = await openDetail(role, sysUserId);
  await user.click(within(detail).getByRole("button", { name: "Edit" }));
  const dialog = await screen.findByRole("dialog", { name: "Edit finding" });
  await within(dialog).findAllByRole("img");
  return { user, dialog };
}
const save = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: /^Save$/ });
const choose = (dialog: HTMLElement, ...files: File[]) =>
  fireEvent.change(within(dialog).getByLabelText("Add evidence photos"), { target: { files } });

describe("foto evidence di form Edit temuan", () => {
  it("pentester pemilik: ikon hapus hanya di foto yang ia unggah, foto rekan tanpa ikon", async () => {
    const { dialog } = await openEdit("pentester", 5);
    expect(within(dialog).getByText("2 of 5 photos")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Remove photo bukti-11.png" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Remove photo bukti-12.png" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Add photo" })).toBeInTheDocument();
  });

  it("foto baru baru diunggah saat Save, sesudah temuan tersimpan, lalu kembali ke detail", async () => {
    const { user, dialog } = await openEdit("pentester", 5);
    const file = png();
    choose(dialog, file);
    expect(within(dialog).getByRole("list", { name: "Photos to be uploaded" })).toBeInTheDocument();
    expect(uploadEvidence).not.toHaveBeenCalled();
    expect(updateFinding).not.toHaveBeenCalled();

    await user.click(save(dialog));
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledWith(1, file));
    expect(updateFinding).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateFinding).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(uploadEvidence).mock.invocationCallOrder[0]!);
    expect(await screen.findByRole("dialog", { name: "Missing Security Headers" })).toBeInTheDocument();
  });

  it("foto yang ditandai hapus baru dihapus saat Save, sesudah unggahan baru", async () => {
    const { user, dialog } = await openEdit("pentester", 5);
    await user.click(within(dialog).getByRole("button", { name: "Remove photo bukti-11.png" }));
    expect(within(dialog).getByText("Removed on Save")).toBeInTheDocument();
    expect(deleteEvidence).not.toHaveBeenCalled();
    choose(dialog, png());

    await user.click(save(dialog));
    await waitFor(() => expect(deleteEvidence).toHaveBeenCalledWith(11));
    expect(vi.mocked(uploadEvidence).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(deleteEvidence).mock.invocationCallOrder[0]!);
  });

  it("Undo membatalkan tanda hapus, jadi tidak ada yang dihapus", async () => {
    const { user, dialog } = await openEdit("pentester", 5);
    await user.click(within(dialog).getByRole("button", { name: "Remove photo bukti-11.png" }));
    // Toolbar teks juga punya Undo.
    await user.click(within(within(dialog).getByRole("group", { name: "Saved evidence photos" })).getByRole("button", { name: "Undo" }));
    await user.click(save(dialog));
    await waitFor(() => expect(updateFinding).toHaveBeenCalledTimes(1));
    expect(deleteEvidence).not.toHaveBeenCalled();
  });

  it("Cancel membuang foto antre dan tanda hapus tanpa menyentuh server", async () => {
    const { user, dialog } = await openEdit("pentester", 5);
    choose(dialog, png());
    await user.click(within(dialog).getByRole("button", { name: "Remove photo bukti-11.png" }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("dialog", { name: "Missing Security Headers" })).toBeInTheDocument();
    expect(updateFinding).not.toHaveBeenCalled();
    expect(uploadEvidence).not.toHaveBeenCalled();
    expect(deleteEvidence).not.toHaveBeenCalled();
  });

  it("unggahan gagal: temuan sudah tersimpan, pesan menyebut berkasnya, Retry upload tidak menyimpan ulang temuan", async () => {
    vi.mocked(uploadEvidence).mockRejectedValueOnce(new ApiError("Photo storage is full", 500));
    const { user, dialog } = await openEdit("pentester", 5);
    const file = png("gagal.png");
    choose(dialog, file);
    await user.click(save(dialog));

    expect(await within(dialog).findByText("gagal.png: Photo storage is full")).toBeInTheDocument();
    expect(within(dialog).getByText("The finding is already saved")).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("Missing Security Headers")).toBeDisabled();
    for (const label of ["Description", "Impact", "Recommendation", "References"]) expect(within(dialog).getByLabelText(label)).toHaveAttribute("contenteditable", "false");
    expect(updateFinding).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole("button", { name: "Retry upload" }));
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledTimes(2));
    expect(uploadEvidence).toHaveBeenLastCalledWith(1, file);
    expect(updateFinding).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("dialog", { name: "Missing Security Headers" })).toBeInTheDocument();
  });

  it("teks temuan bisa diformat lewat satu toolbar, dan terkunci selama menyimpan", async () => {
    let finish = () => {};
    vi.mocked(updateFinding).mockImplementation(() => new Promise((resolve) => { finish = () => resolve({} as Finding); }));
    const { user, dialog } = await openEdit("pentester", 5);
    const box = within(dialog).getByLabelText("Description");
    await user.click(box);
    await user.keyboard("{Control>}a{/Control}");
    await user.click(within(within(dialog).getByRole("toolbar", { name: "Text formatting" })).getByRole("button", { name: "Italic" }));
    await user.click(save(dialog));
    await waitFor(() => expect(updateFinding).toHaveBeenCalledWith(1, expect.objectContaining({ description: "[i]x[/i]" })));
    expect(box).toHaveAttribute("contenteditable", "false");
    finish();
    expect(await screen.findByRole("dialog", { name: "Missing Security Headers" })).toBeInTheDocument();
  });

  it("Tech Lead menghapus foto siapa pun lewat form Edit tapi tidak bisa menambah", async () => {
    const { user, dialog } = await openEdit("tech_lead", 2);
    expect(within(dialog).queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: /^Remove photo / })).toHaveLength(2);
    expect(within(dialog).getByText("You can remove photos, but only the pentester can add them.")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Remove photo bukti-12.png" }));
    await user.click(save(dialog));
    await waitFor(() => expect(deleteEvidence).toHaveBeenCalledWith(12));
    expect(updateFinding).toHaveBeenCalledTimes(1);
  });

  it("Technical Writer mengedit temuan tapi hanya melihat foto", async () => {
    const { dialog } = await openEdit("technical_writer", 8);
    expect(within(dialog).queryByRole("button", { name: /Add photo|Remove photo/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText("View only. Photos are added and removed by the pentester.")).toBeInTheDocument();
  });
});

describe("tab Evidence di modal detail tetap hanya untuk melihat", () => {
  it("pentester pemilik tidak mendapat tombol tambah atau hapus foto di tab", async () => {
    const { user, detail } = await openDetail("pentester", 5);
    await user.click(within(detail).getByRole("tab", { name: "Evidence" }));
    await within(detail).findAllByRole("img");
    expect(within(detail).queryByRole("button", { name: /Add photo|Remove photo|Choose photo/ })).not.toBeInTheDocument();
    expect(within(detail).queryByLabelText("Add evidence photos")).not.toBeInTheDocument();
  });
});

describe("tombol Edit di modal detail", () => {
  // Pemilik temuan (pentester 5), Tech Lead, dan Technical Writer boleh mengubah; PM dan pentester lain tidak.
  it.each([
    ["pentester", 5, true],
    ["tech_lead", 2, true],
    ["technical_writer", 8, true],
    ["project_manager", 7, false],
    ["pentester", 9, false],
  ] as const)("%s (sys_user_id %i) melihat Edit: %s", async (role, sysUserId, shown) => {
    const { detail } = await openDetail(role, sysUserId);
    expect(within(detail).queryByRole("button", { name: "Edit" }) !== null).toBe(shown);
  });
});
