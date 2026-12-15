import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Evidence } from "@/entities/finding";
import { EvidenceEditor } from "./evidence-editor";

// Foto diambil lewat apiBlobRequest; tes tidak butuh jaringan.
vi.mock("@/shared/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/api")>()),
  apiBlobRequest: vi.fn(() => Promise.resolve(new Blob(["x"], { type: "image/png" }))),
}));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const photo = (id: number): Evidence =>
  ({ evidence_id: id, file_name: `bukti-${id}.png`, s3_bucket: "local", s3_key: `k${id}` }) as Evidence;
const png = (name = "baru.png", size = 2048) => new File([new Uint8Array(size)], name, { type: "image/png" });

type Props = Partial<React.ComponentProps<typeof EvidenceEditor>>;
function mount(props: Props = {}) {
  const handlers = { onQueue: vi.fn(), onUnqueue: vi.fn(), onRemove: vi.fn(), onUndo: vi.fn() };
  render(
    <EvidenceEditor evidences={[]} removedIds={[]} queued={[]} canAdd canDelete={() => true} {...handlers} {...props} />,
  );
  return { ...handlers, user: userEvent.setup() };
}
const choose = (...files: File[]) => fireEvent.change(screen.getByLabelText("Add evidence photos"), { target: { files } });

describe("bagian foto di form Edit", () => {
  it("judulnya memuat jumlah foto: yang dipertahankan ditambah yang antre, tanpa yang ditandai hapus", async () => {
    mount({ evidences: [photo(1), photo(2), photo(3)], removedIds: [2], queued: [png()] });
    expect(screen.getByRole("heading", { name: /Screenshot \/ Evidence/ })).toBeInTheDocument();
    expect(screen.getByText("3 of 5 photos")).toBeInTheDocument();
    expect(screen.getByText("Photos are saved when you click Save. Cancel discards your changes.")).toBeInTheDocument();
    expect(await screen.findAllByRole("img", { name: /bukti-/ })).toHaveLength(3);
  });

  it("foto yang dipilih hanya diantre ke form, belum diunggah", () => {
    const { onQueue } = mount({ evidences: [photo(1)] });
    const file = png();
    choose(file);
    expect(onQueue).toHaveBeenCalledWith([file]);
  });

  it("foto antre tampil di daftar dengan penanda dan bisa dikeluarkan lagi", async () => {
    const { onUnqueue, user } = mount({ evidences: [photo(1)], queued: [png("baru.png"), png("kedua.png")] });
    const list = screen.getByRole("list", { name: "Photos to be uploaded" });
    expect(within(list).getByText("baru.png")).toBeInTheDocument();
    expect(within(list).getAllByText(/uploaded when you click Save/)).toHaveLength(2);
    expect(within(list).getAllByText("New")).toHaveLength(2);
    await user.click(within(list).getByRole("button", { name: "Remove photo kedua.png" }));
    expect(onUnqueue).toHaveBeenCalledWith(1);
  });

  it("ikon hapus menandai foto tersimpan; foto yang ditandai tampil pudar dan bisa di-Undo", async () => {
    const { onRemove, onUndo, user } = mount({ evidences: [photo(1), photo(2)], removedIds: [2] });
    await screen.findAllByRole("img");
    await user.click(screen.getByRole("button", { name: "Remove photo bukti-1.png" }));
    expect(onRemove).toHaveBeenCalledWith(1);

    expect(screen.queryByRole("button", { name: "Remove photo bukti-2.png" })).not.toBeInTheDocument();
    expect(screen.getByText("Removed on Save")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith(2);
  });

  it("foto keenam ditolak dengan petunjuk, dihitung bersama yang tersimpan dan yang antre", () => {
    const { onQueue } = mount({ evidences: [photo(1), photo(2), photo(3)], queued: [png("a.png")] });
    choose(png("b.png"), png("c.png"));
    expect(screen.getByRole("alert")).toHaveTextContent("At most 5 photos per finding. Remove one to add another.");
    expect(onQueue).not.toHaveBeenCalled();
  });

  it("foto yang ditandai hapus membebaskan tempat untuk yang baru", () => {
    const { onQueue } = mount({ evidences: [photo(1), photo(2), photo(3), photo(4), photo(5)], removedIds: [5] });
    choose(png("pengganti.png"));
    expect(onQueue).toHaveBeenCalledTimes(1);
  });

  it("berkas yang bukan PNG/JPEG atau lebih dari 5 MB ditolak dengan nama berkasnya", () => {
    const { onQueue } = mount();
    choose(new File(["pdf"], "dokumen.pdf", { type: "application/pdf" }));
    expect(screen.getByRole("alert")).toHaveTextContent("dokumen.pdf must be a PNG or JPEG photo of at most 5 MB.");
    choose(png("besar.png", 5 * 1024 * 1024 + 1));
    expect(screen.getByRole("alert")).toHaveTextContent("besar.png must be a PNG or JPEG photo of at most 5 MB.");
    expect(onQueue).not.toHaveBeenCalled();
  });

  it("tanpa foto, yang boleh menambah melihat dropzone dan bisa drag-drop", () => {
    const { onQueue } = mount();
    const zone = screen.getByRole("group", { name: "Upload evidence photos" });
    expect(within(zone).getByRole("button", { name: "Choose photo" })).toBeInTheDocument();
    const file = png("seret.png");
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(onQueue).toHaveBeenCalledWith([file]);
  });

  it("selama menyimpan semua kontrol terkunci", async () => {
    mount({ evidences: [photo(1)], queued: [png()], disabled: true });
    await screen.findAllByRole("img");
    expect(screen.getByRole("button", { name: "Add photo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove photo bukti-1.png" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove photo baru.png" })).toBeDisabled();
    expect(screen.getByLabelText("Add evidence photos")).toBeDisabled();
  });
});

describe("bagian foto di form Edit: hak", () => {
  it("sudah lima foto: tidak ada tombol tambah, ada keterangannya", () => {
    mount({ evidences: [photo(1), photo(2), photo(3), photo(4), photo(5)] });
    expect(screen.queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
    expect(screen.getByText("5 of 5 photos. Remove one to add another.")).toBeInTheDocument();
  });

  it("pentester: ikon hapus hanya di foto miliknya, dengan keterangannya", async () => {
    mount({ evidences: [photo(1), photo(2), photo(3)], canDelete: (e) => e.evidence_id !== 3 });
    await screen.findAllByRole("img");
    expect(screen.getAllByRole("button", { name: /^Remove photo bukti-/ })).toHaveLength(2);
    expect(screen.getByText("You can only remove photos you uploaded yourself.")).toBeInTheDocument();
  });

  it("hanya boleh menghapus (Tech Lead): tanpa tombol tambah, dengan keterangan", async () => {
    mount({ evidences: [photo(1)], canAdd: false });
    await screen.findAllByRole("img");
    expect(screen.queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Add evidence photos")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove photo bukti-1.png" })).toBeInTheDocument();
    expect(screen.getByText("You can remove photos, but only the pentester can add them.")).toBeInTheDocument();
  });

  it("hanya melihat (Technical Writer): tanpa tombol apa pun, dengan keterangan", async () => {
    mount({ evidences: [photo(1)], canAdd: false, canDelete: () => false });
    await screen.findAllByRole("img");
    expect(screen.queryByRole("button", { name: /Add photo|Remove photo/ })).not.toBeInTheDocument();
    expect(screen.getByText("View only. Photos are added and removed by the pentester.")).toBeInTheDocument();
  });

  it("belum ada foto dan tidak boleh menambah: hanya bilang belum ada", () => {
    mount({ canAdd: false, canDelete: () => false });
    expect(screen.getByText("No evidence uploaded.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Upload evidence photos" })).not.toBeInTheDocument();
  });

  it("berkas lama non-lokal tetap terdaftar dan tidak dihitung ke batas foto", () => {
    mount({ evidences: [photo(1), { evidence_id: 8, file_name: "lama.pdf", s3_bucket: "arsip", s3_key: "x" } as Evidence] });
    expect(screen.getByText("1 of 5 photos")).toBeInTheDocument();
    expect(screen.getByText("lama.pdf")).toBeInTheDocument();
  });
});
