import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EvidenceUploader } from "./evidence-uploader";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:photo-preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

function Upload({ disabled = false }: { disabled?: boolean }) {
  const [files, setFiles] = useState<File[]>([]);
  return <EvidenceUploader files={files} onChange={setFiles} disabled={disabled} />;
}

it("menerima foto lewat drag-drop dan bisa menghapusnya dari antrean", () => {
  render(<Upload />);
  const photo = new File([new Uint8Array(2048)], "bukti-login.png", { type: "image/png" });
  fireEvent.drop(screen.getByRole("group", { name: "Upload evidence photos" }), { dataTransfer: { files: [photo] } });
  expect(screen.getByAltText("Preview bukti-login.png")).toBeInTheDocument();
  expect(screen.getByText("2 KB")).toBeInTheDocument();
  expect(screen.getByText("1 of 5 photos")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove photo bukti-login.png" }));
  expect(screen.queryByAltText("Preview bukti-login.png")).not.toBeInTheDocument();
});

it("menolak berkas selain foto dan memberi petunjuk perbaikan", () => {
  render(<Upload />);
  fireEvent.change(screen.getByLabelText("Evidence photos"), { target: { files: [new File(["pdf"], "dokumen.pdf", { type: "application/pdf" })] } });
  expect(screen.getByText("Use PNG/JPEG photos, at most 5 MB each.")).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

it("mengunci pilihan dan drag-drop selama unggah berjalan", () => {
  render(<Upload disabled />);
  expect(screen.getByRole("button", { name: "Choose photo" })).toBeDisabled();
  fireEvent.drop(screen.getByRole("group", { name: "Upload evidence photos" }), { dataTransfer: { files: [new File(["png"], "foto.png", { type: "image/png" })] } });
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
