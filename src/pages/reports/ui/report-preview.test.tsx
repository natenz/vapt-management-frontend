import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReportPreview } from "./report-preview";

// Tab yang terbuka sejak sebelum deploy meminta file versi lama, yang sudah tidak ada di server.
vi.mock("docx-preview", () => {
  throw new TypeError("Failed to fetch dynamically imported module: http://app.test/assets/docx-preview-lama.js");
});

describe("ReportPreview", () => {
  it("file aplikasi versi lama sudah tidak ada: minta muat ulang halaman, bukan menampilkan galat teknis", async () => {
    render(<ReportPreview pending={false} title="Report" preview={{ kind: "docx", file: new Blob(["x"]) }} />);
    expect(await screen.findByRole("button", { name: "Reload page" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("The app may have been updated");
    expect(screen.queryByText(/dynamically imported/)).not.toBeInTheDocument();
  });
});
