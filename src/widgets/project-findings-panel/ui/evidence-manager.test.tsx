import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteEvidence, uploadEvidence, type Evidence, type Finding } from "@/entities/finding";
import { ApiError } from "@/shared/api";
import { EvidenceManager } from "./evidence-manager";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  uploadEvidence: vi.fn(),
  deleteEvidence: vi.fn(),
}));
// Foto diambil lewat apiBlobRequest; tes tidak butuh jaringan.
vi.mock("@/shared/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/api")>()),
  apiBlobRequest: vi.fn(() => Promise.resolve(new Blob(["x"], { type: "image/png" }))),
}));

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(uploadEvidence).mockResolvedValue({} as Evidence);
  vi.mocked(deleteEvidence).mockResolvedValue(undefined as Awaited<ReturnType<typeof deleteEvidence>>);
});
afterEach(cleanup);

const photo = (id: number, uploadedBy = 5): Evidence =>
  ({ evidence_id: id, file_name: `bukti-${id}.png`, s3_bucket: "local", s3_key: `k${id}`, uploaded_by: uploadedBy }) as Evidence;
const finding = (evidences: Evidence[]) =>
  ({ vulna_id: 123, project_id: 42, custom_title: "SQL Injection", evidences }) as Finding;
const png = (name = "baru.png", size = 2048) => new File([new Uint8Array(size)], name, { type: "image/png" });

function mount(evidences: Evidence[], opts: { canAdd?: boolean; canDelete?: (e: Evidence) => boolean } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EvidenceManager finding={finding(evidences)} canAdd={opts.canAdd ?? true} canDelete={opts.canDelete ?? (() => true)} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const choose = (...files: File[]) => fireEvent.change(screen.getByLabelText("Add evidence photos"), { target: { files } });

describe("tab Evidence: menambah foto", () => {
  it("menampilkan jumlah foto dan tombol Add photo", async () => {
    mount([photo(1), photo(2)]);
    expect(screen.getByText("2 of 5 photos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add photo" })).toBeInTheDocument();
    expect(await screen.findAllByRole("img")).toHaveLength(2);
  });

  it("foto yang dipilih langsung diunggah ke temuan itu, tanpa tombol Save", async () => {
    mount([photo(1)]);
    const file = png();
    choose(file);
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledWith(123, file));
  });

  it("beberapa foto diunggah berurutan", async () => {
    mount([]);
    const [a, b] = [png("a.png"), png("b.png")];
    choose(a, b);
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledTimes(2));
    expect(vi.mocked(uploadEvidence).mock.calls.map((c) => c[1])).toEqual([a, b]);
  });

  it("selama mengunggah tampil penanda dan pilihan dikunci, lalu bebas lagi", async () => {
    let finish: (e: Evidence) => void = () => undefined;
    vi.mocked(uploadEvidence).mockReturnValueOnce(new Promise<Evidence>((resolve) => { finish = resolve; }));
    mount([photo(1)]);
    choose(png("lambat.png"));

    const status = await screen.findByRole("status", { name: "Uploading" });
    expect(status).toBeInTheDocument();
    expect(screen.getByText("lambat.png")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();

    finish({} as Evidence);
    await waitFor(() => expect(screen.queryByRole("status", { name: "Uploading" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add photo" })).toBeInTheDocument();
  });

  it("foto keenam ditolak dengan petunjuk, tanpa memanggil server", () => {
    mount([photo(1), photo(2), photo(3), photo(4)]);
    choose(png("a.png"), png("b.png"));
    expect(screen.getByRole("alert")).toHaveTextContent("At most 5 photos per finding. Remove one to add another.");
    expect(uploadEvidence).not.toHaveBeenCalled();
  });

  it("berkas yang bukan PNG/JPEG atau lebih dari 5 MB ditolak dengan nama berkasnya", () => {
    mount([]);
    choose(new File(["pdf"], "dokumen.pdf", { type: "application/pdf" }));
    expect(screen.getByRole("alert")).toHaveTextContent("dokumen.pdf must be a PNG or JPEG photo of at most 5 MB.");
    choose(png("besar.png", 5 * 1024 * 1024 + 1));
    expect(screen.getByRole("alert")).toHaveTextContent("besar.png must be a PNG or JPEG photo of at most 5 MB.");
    expect(uploadEvidence).not.toHaveBeenCalled();
  });

  it("gagal unggah menampilkan pesan dari server dan pilihan bebas lagi", async () => {
    vi.mocked(uploadEvidence).mockRejectedValueOnce(new ApiError("Photo storage is full", 500));
    mount([photo(1)]);
    choose(png());
    expect(await screen.findByRole("alert")).toHaveTextContent("Photo storage is full");
    expect(screen.getByRole("button", { name: "Add photo" })).toBeInTheDocument();
  });

  it("tanpa foto, yang boleh menambah melihat dropzone dan bisa drag-drop", async () => {
    mount([]);
    const zone = screen.getByRole("group", { name: "Upload evidence photos" });
    expect(within(zone).getByRole("button", { name: "Choose photo" })).toBeInTheDocument();
    const file = png("seret.png");
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledWith(123, file));
  });

  it("sudah lima foto: tidak ada tombol tambah, ada keterangannya", () => {
    mount([photo(1), photo(2), photo(3), photo(4), photo(5)]);
    expect(screen.queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
    expect(screen.getByText("5 of 5 photos. Remove one to add another.")).toBeInTheDocument();
  });
});

describe("tab Evidence: menghapus foto", () => {
  it("ikon hapus membuka konfirmasi dengan nama berkas; Cancel tidak menghapus apa pun", async () => {
    const user = mount([photo(1), photo(2)]);
    await user.click(await screen.findByRole("button", { name: "Remove photo bukti-2.png" }));

    const popup = await screen.findByRole("dialog", { name: "Delete this photo?" });
    expect(within(popup).getByText("bukti-2.png")).toBeInTheDocument();
    expect(within(popup).getByText(/removed from the finding and from the Word report\. This cannot be undone\./)).toBeInTheDocument();
    expect(deleteEvidence).not.toHaveBeenCalled();

    await user.click(within(popup).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Delete this photo?" })).not.toBeInTheDocument());
    expect(deleteEvidence).not.toHaveBeenCalled();
  });

  it("Delete photo menghapus foto yang dipilih lalu menutup konfirmasi", async () => {
    const user = mount([photo(1), photo(2)]);
    await user.click(await screen.findByRole("button", { name: "Remove photo bukti-2.png" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Delete this photo?" })).getByRole("button", { name: "Delete photo" }));

    await waitFor(() => expect(deleteEvidence).toHaveBeenCalledWith(2));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Delete this photo?" })).not.toBeInTheDocument());
  });

  it("gagal hapus: pesan server tampil di konfirmasi dan konfirmasinya tetap terbuka", async () => {
    vi.mocked(deleteEvidence).mockRejectedValueOnce(new ApiError("you cannot delete this evidence", 403));
    const user = mount([photo(1)]);
    await user.click(await screen.findByRole("button", { name: "Remove photo bukti-1.png" }));
    const popup = await screen.findByRole("dialog", { name: "Delete this photo?" });
    await user.click(within(popup).getByRole("button", { name: "Delete photo" }));
    expect(await within(popup).findByText("you cannot delete this evidence")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Delete this photo?" })).toBeInTheDocument();
  });

  it("ikon hapus hanya muncul di foto yang boleh dihapus, dengan keterangannya", async () => {
    mount([photo(1, 5), photo(2, 9), photo(3, 5)], { canDelete: (e) => e.uploaded_by === 5 });
    await screen.findAllByRole("img");
    expect(screen.getAllByRole("button", { name: /^Remove photo / }).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Remove photo bukti-1.png",
      "Remove photo bukti-3.png",
    ]);
    expect(screen.getByText("You can add photos to this finding, but only remove photos you uploaded yourself.")).toBeInTheDocument();
  });
});

describe("tab Evidence: yang tidak boleh mengubah", () => {
  it("hanya melihat: tanpa tombol tambah dan hapus, dengan keterangan", async () => {
    mount([photo(1)], { canAdd: false, canDelete: () => false });
    await screen.findByRole("img");
    expect(screen.queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Add evidence photos")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove photo / })).not.toBeInTheDocument();
    expect(screen.getByText("View only. Photos are added by the pentester on the finding.")).toBeInTheDocument();
  });

  it("belum ada foto dan tidak boleh menambah: hanya bilang belum ada", () => {
    mount([], { canAdd: false, canDelete: () => false });
    expect(screen.getByText("No evidence uploaded.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Upload evidence photos" })).not.toBeInTheDocument();
  });

  it("yang hanya boleh menghapus (tanpa menambah) tidak diberi keterangan 'View only'", async () => {
    mount([photo(1)], { canAdd: false, canDelete: () => true });
    expect(await screen.findByRole("button", { name: "Remove photo bukti-1.png" })).toBeInTheDocument();
    expect(screen.queryByText(/View only/)).not.toBeInTheDocument();
  });
});

describe("tab Evidence: berkas lama", () => {
  it("berkas non-lokal tetap terdaftar dan tidak dihitung ke batas foto", () => {
    mount([photo(1), { evidence_id: 8, file_name: "lama.pdf", s3_bucket: "arsip", s3_key: "x" } as Evidence]);
    expect(screen.getByText("1 of 5 photos")).toBeInTheDocument();
    expect(screen.getByText("lama.pdf")).toBeInTheDocument();
  });
});
