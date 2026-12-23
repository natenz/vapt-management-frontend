import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfFile } from "../model/pdf";
import { PdfPages } from "./pdf-pages";

const pdf = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock("../model/pdf", async (load) => ({ ...(await load<object>()), openPdf: pdf.openPdf }));

/** PDF tiruan: halamannya menggambar nama file ke atribut kanvas. */
function fakePdf(name: string, pages: number, draw: () => Promise<void> = async () => {}) {
  const file = {
    pages: Array.from({ length: pages }, (_, i) => ({
      width: 600,
      height: 800,
      render: vi.fn(async (canvas: HTMLCanvasElement) => { await draw(); canvas.dataset.from = `${name}-${i + 1}`; }),
      find: async () => undefined,
    })),
    headings: async () => [],
    close: vi.fn(),
  } satisfies PdfFile;
  return file;
}
const drawn = () => [...document.querySelectorAll("canvas")].map((c) => c.dataset.from);

beforeEach(() => { vi.resetAllMocks(); });

describe("PdfPages", () => {
  it("menampilkan semua halaman dengan nama yang bisa dibaca pembaca layar", async () => {
    pdf.openPdf.mockResolvedValue(fakePdf("a", 2));
    render(<PdfPages file={new Blob(["a"])} />);
    expect(await screen.findByRole("img", { name: "Page 1 of 2" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Page 2 of 2" })).toBeInTheDocument();
    await waitFor(() => expect(drawn()).toEqual(["a-1", "a-2"]));
  });

  it("file baru: halaman lama tetap tampil sampai yang baru selesai digambar", async () => {
    const first = fakePdf("lama", 2);
    pdf.openPdf.mockResolvedValueOnce(first);
    const view = render(<PdfPages file={new Blob(["a"])} />);
    await waitFor(() => expect(drawn()).toEqual(["lama-1", "lama-2"]));
    const scroller = screen.getByRole("group", { name: "Report pages" });
    const page = screen.getByRole("img", { name: "Page 1 of 2" });

    let finish = () => {};
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    pdf.openPdf.mockResolvedValueOnce(fakePdf("baru", 3, () => gate));
    view.rerender(<PdfPages file={new Blob(["b"])} />);
    expect(await screen.findByRole("img", { name: "Page 3 of 3" })).toBeInTheDocument();
    // Kotak halaman dan penggulungnya elemen yang sama, jadi posisi gulir tidak berubah.
    expect(screen.getByRole("group", { name: "Report pages" })).toBe(scroller);
    expect(screen.getByRole("img", { name: "Page 1 of 3" })).toBe(page);
    expect(drawn()).toEqual(["lama-1", "lama-2"]);
    finish();
    await waitFor(() => expect(drawn()).toEqual(["baru-1", "baru-2", "baru-3"]));
    expect(first.close).toHaveBeenCalled();
  });

  it("file lama yang baru selesai dibuka belakangan tidak menimpa yang baru", async () => {
    let finish = (_: PdfFile) => {};
    pdf.openPdf.mockReturnValueOnce(new Promise<PdfFile>((resolve) => { finish = resolve; }));
    const view = render(<PdfPages file={new Blob(["a"])} />);
    pdf.openPdf.mockResolvedValueOnce(fakePdf("baru", 1));
    view.rerender(<PdfPages file={new Blob(["b"])} />);
    await waitFor(() => expect(drawn()).toEqual(["baru-1"]));
    const late = fakePdf("telat", 1);
    finish(late);
    await waitFor(() => expect(late.close).toHaveBeenCalled());
    expect(drawn()).toEqual(["baru-1"]);
  });

  it("pindah ke bagian lain: halaman lama langsung hilang dan mulai dari atas", async () => {
    pdf.openPdf.mockResolvedValue(fakePdf("a", 1));
    const view = render(<PdfPages target="details" file={new Blob(["a"])} />);
    await waitFor(() => expect(drawn()).toEqual(["a-1"]));
    const scroller = screen.getByRole("group", { name: "Report pages" });
    scroller.scrollTop = 300;
    view.rerender(<PdfPages target="statement" />);
    expect(drawn()).toEqual([]);
    expect(screen.getByText("Preparing the preview…")).toBeInTheDocument();
    expect(scroller.scrollTop).toBe(0);
  });

  it("perbesar dan perkecil, lalu kembali selebar kolom", async () => {
    pdf.openPdf.mockResolvedValue(fakePdf("a", 1));
    const user = userEvent.setup();
    render(<PdfPages file={new Blob(["a"])} />);
    const page = await screen.findByRole("img", { name: "Page 1 of 1" });
    expect(screen.getByRole("button", { name: "Fit width" })).toHaveAttribute("aria-pressed", "true");
    const before = page.style.width;
    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(parseFloat(page.style.width)).toBeGreaterThan(parseFloat(before));
    expect(screen.getByRole("button", { name: "Fit width" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Fit width" }));
    expect(page.style.width).toBe(before);
  });

  it("aplikasi sudah diperbarui sejak halaman dibuka: minta muat ulang", async () => {
    const { OutdatedAppError } = await import("../model/pdf");
    pdf.openPdf.mockRejectedValue(new OutdatedAppError());
    render(<PdfPages file={new Blob(["a"])} />);
    expect(await screen.findByRole("button", { name: "Reload page" })).toBeInTheDocument();
  });
});
