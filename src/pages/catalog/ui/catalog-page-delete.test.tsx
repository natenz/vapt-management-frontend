import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

const api = vi.hoisted(() => ({ listCatalog: vi.fn(), deleteCatalog: vi.fn() }));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const entry = (vulna_id: number, title: string) => ({ vulna_id, title, severity: "Medium", status: "approved" });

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
  await screen.findByText("Dummy XSS");
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "approved" ? [entry(7, "Dummy XSS"), entry(8, "CSRF")] : []));
  api.deleteCatalog.mockResolvedValue(null);
});
afterEach(cleanup);

async function ask(title: string) {
  await userEvent.click(screen.getByRole("button", { name: `Delete ${title}` }));
  return screen.getByRole("dialog");
}

describe("katalog: hapus entri", () => {
  it.each(["tech_lead"])("%s mendapat tombol Delete per baris", async (role) => {
    await mount(role);
    expect(screen.getByRole("button", { name: "Delete Dummy XSS" })).toBeInTheDocument();
  });

  it.each(["pentester", "technical_writer"])("%s tidak bisa menghapus", async (role) => {
    await mount(role);
    expect(screen.queryByRole("button", { name: /^Delete / })).not.toBeInTheDocument();
  });

  it("meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    await mount();
    const dialog = await ask("Dummy XSS");
    expect(within(dialog).getByText(/"Dummy XSS" will be removed/)).toBeInTheDocument();
    expect(within(dialog).getByText(/cannot be undone/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.deleteCatalog).not.toHaveBeenCalled();
  });

  it("menghapus entri yang dipilih lalu memuat ulang katalog", async () => {
    await mount();
    const dialog = await ask("Dummy XSS");
    const before = api.listCatalog.mock.calls.length;
    await userEvent.click(within(dialog).getByRole("button", { name: "Yes, delete entry" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.deleteCatalog).toHaveBeenCalledTimes(1);
    expect(api.deleteCatalog).toHaveBeenCalledWith(7);
    await waitFor(() => expect(api.listCatalog.mock.calls.length).toBeGreaterThan(before));
  });

  it("menampilkan pesan server bila gagal dan dialog tetap terbuka", async () => {
    api.deleteCatalog.mockRejectedValue(new Error("catalog vulnerability not found"));
    await mount();
    const dialog = await ask("CSRF");
    await userEvent.click(within(dialog).getByRole("button", { name: "Yes, delete entry" }));
    expect(await within(dialog).findByText("catalog vulnerability not found")).toBeInTheDocument();
  });
});
