import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogImport } from "@/entities/catalog";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  Element.prototype.scrollIntoView ??= () => {};
});

const api = vi.hoisted(() => ({ listCatalog: vi.fn(), importCatalog: vi.fn() }));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const line = (row: number, title: string, result: "new" | "duplicate" | "invalid", extra: Partial<CatalogImport["rows"][number]> = {}) => ({
  row, title, severity: "Medium", asset_types: ["web"], cwe: "CWE-352", result, warnings: [], ...extra,
});
const preview: CatalogImport = {
  dry_run: true, new: 2, duplicate: 2, invalid: 1, imported: 0,
  rows: [
    line(2, "CSRF", "new"),
    line(3, "Insecure Data Storage", "new", { asset_types: [], warnings: ["no recommendation"] }),
    line(4, "SQL Injection", "duplicate", { reason: "already in the catalog" }),
    line(5, "CSRF", "duplicate", { reason: "same title as row 2" }),
    line(6, "Rusak", "invalid", { severity: "Urgent", reason: "Severity must be Critical, High, Medium, Low, or Informational." }),
  ],
};

async function mount(role = "tech_lead") {
  useSession.setState({
    token: "tok",
    user: sessionUserFor(role as BuiltInRole, 2),
  });
  const { CatalogPage } = await import("./catalog-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/catalog"]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("Weak Password");
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) =>
    q.status === "approved" ? [{ vulna_id: 1, title: "Weak Password", severity: "Medium", status: "approved" }] : [],
  );
  api.importCatalog.mockImplementation(async (_file: File, dryRun: boolean) => (dryRun ? preview : { ...preview, dry_run: false, imported: 2 }));
});
afterEach(cleanup);

const file = new File(["Title,Severity\nCSRF,Medium\n"], "katalog.csv", { type: "text/csv" });

async function choose() {
  await userEvent.click(screen.getByRole("button", { name: "Import CSV" }));
  const dialog = screen.getByRole("dialog");
  await userEvent.upload(within(dialog).getByLabelText("CSV file"), file);
  return dialog;
}

const rowOf = (dialog: HTMLElement, number: number) =>
  within(dialog).getAllByRole("row").find((r) => r.querySelector("td")?.textContent === String(number)) as HTMLElement;

describe("katalog: impor CSV", () => {
  it.each(["tech_lead"])("%s mendapat tombol Import CSV", async (role) => {
    await mount(role);
    expect(screen.getByRole("button", { name: "Import CSV" })).toBeInTheDocument();
  });

  it.each(["pentester", "technical_writer"])("%s tidak bisa mengimpor", async (role) => {
    await mount(role);
    expect(screen.queryByRole("button", { name: "Import CSV" })).not.toBeInTheDocument();
  });

  it("menampilkan pratinjau per baris sebelum menyimpan apa pun", async () => {
    await mount();
    const dialog = await choose();
    expect(await within(dialog).findByText("2 new · 2 skipped as duplicates · 1 with problems")).toBeInTheDocument();
    expect(api.importCatalog).toHaveBeenCalledTimes(1);
    expect(api.importCatalog).toHaveBeenCalledWith(file, true);
    expect(within(rowOf(dialog, 2)).getByText("New")).toBeInTheDocument();
    expect(within(rowOf(dialog, 3)).getByText("New, no recommendation")).toBeInTheDocument();
    expect(within(rowOf(dialog, 3)).getByText("All types")).toBeInTheDocument();
    expect(within(rowOf(dialog, 4)).getByText("Already in catalog")).toBeInTheDocument();
    expect(within(rowOf(dialog, 5)).getByText("Same title as row 2")).toBeInTheDocument();
    expect(within(rowOf(dialog, 6)).getByText("Severity must be Critical, High, Medium, Low, or Informational.")).toBeInTheDocument();
  });

  it("menyimpan setelah dikonfirmasi, lalu menutup dialog dan memuat ulang katalog", async () => {
    await mount();
    const dialog = await choose();
    const before = api.listCatalog.mock.calls.length;
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 2 entries" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.importCatalog).toHaveBeenLastCalledWith(file, false);
    await waitFor(() => expect(api.listCatalog.mock.calls.length).toBeGreaterThan(before));
  });

  it("tanpa baris baru tidak ada tombol impor", async () => {
    api.importCatalog.mockResolvedValue({ ...preview, new: 0, duplicate: 1, invalid: 0, rows: [preview.rows[2]] });
    await mount();
    const dialog = await choose();
    expect(await within(dialog).findByText("Nothing new to import.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
  });

  it("menampilkan pesan server bila berkas tidak bisa dibaca", async () => {
    api.importCatalog.mockRejectedValue(new Error("The CSV file is empty."));
    await mount();
    const dialog = await choose();
    expect(await within(dialog).findByText("The CSV file is empty.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
  });
});
