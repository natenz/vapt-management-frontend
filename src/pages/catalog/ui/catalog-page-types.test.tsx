import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import { useSession } from "@/entities/session";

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

const api = vi.hoisted(() => ({
  listCatalog: vi.fn(),
  createCatalog: vi.fn(),
  updateCatalog: vi.fn(),
  reviewCatalog: vi.fn(),
  getNvdStatus: vi.fn(),
}));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const entry = (vulna_id: number, title: string, asset_types: string[]): CatalogVulna => ({ vulna_id, title, severity: "High", status: "approved", asset_types });
const ENTRIES = [
  entry(1, "SQL Injection", ["web", "api"]),
  entry(2, "Penyimpanan tidak aman", ["mobile"]),
  entry(3, "Telnet aktif", ["network"]),
  entry(4, "Pesan error berlebihan", []),
];

function Url() {
  return <output aria-label="URL">{useLocation().search}</output>;
}

async function mount(role: "tech_lead" | "pentester") {
  useSession.setState({
    token: "tok",
    user: { sys_user_id: 4, username: "u", email: "u@test", role_id: 2, role: { role_id: 2, role_name: role } },
  });
  const { CatalogPage } = await import("./catalog-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/catalog"]}>
        <CatalogPage />
        <Url />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("SQL Injection");
}

const row = (title: string) => screen.getByText(title).closest("tr") as HTMLElement;
const chips = () => screen.getByRole("group", { name: "Saring tipe asset" });
const chipNames = () => within(chips()).getAllByRole("button").map((b) => b.textContent);
const types = (dialog: HTMLElement) => within(dialog).getByRole("group", { name: "Berlaku untuk" });
const box = (dialog: HTMLElement, label: string) => within(types(dialog)).getByRole("checkbox", { name: label }) as HTMLInputElement;
const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: /^(Simpan|Kirim pengajuan)$/ }));

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "approved" ? ENTRIES : []));
  api.getNvdStatus.mockResolvedValue({ enabled: false });
  api.createCatalog.mockResolvedValue(ENTRIES[0]);
  api.updateCatalog.mockResolvedValue(ENTRIES[0]);
});
afterEach(cleanup);

describe("katalog per tipe asset", () => {
  it("tabel menulis tipe tiap entri", async () => {
    await mount("tech_lead");
    expect(within(row("SQL Injection")).getByText("Web")).toBeInTheDocument();
    expect(within(row("SQL Injection")).getByText("API")).toBeInTheDocument();
    expect(within(row("Pesan error berlebihan")).getByText("Semua tipe")).toBeInTheDocument();
  });

  it("tech lead melihat semua tipe dan bisa menyaringnya", async () => {
    await mount("tech_lead");
    expect(chipNames()).toEqual(["Semua", "Web", "API", "Mobile", "Network"]);
    await userEvent.click(within(chips()).getByRole("button", { name: "Mobile" }));
    expect(screen.getByText("Penyimpanan tidak aman")).toBeInTheDocument();
    expect(screen.getByText("Pesan error berlebihan")).toBeInTheDocument();
    expect(screen.queryByText("SQL Injection")).not.toBeInTheDocument();
    expect(within(chips()).getByRole("button", { name: "Mobile" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("URL")).toHaveTextContent("type=mobile");
    expect(screen.getByText("Menampilkan 2 dari 4 kerentanan")).toBeInTheDocument();
  });

  it("pentester melihat seluruh katalog dengan saringan yang sama", async () => {
    await mount("pentester");
    for (const title of ENTRIES.map((e) => e.title)) expect(screen.getByText(title)).toBeInTheDocument();
    expect(chipNames()).toEqual(["Semua", "Web", "API", "Mobile", "Network"]);
    expect(screen.queryByText(/asset yang ditugaskan ke kamu/)).not.toBeInTheDocument();
  });

  it("entri baru menyimpan tipe yang dicentang, urut tetap", async () => {
    await mount("tech_lead");
    await userEvent.click(screen.getByRole("button", { name: "Tambah ke catalog" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Judul"), { target: { value: "XSS" } });
    fireEvent.change(within(dialog).getByLabelText("Severity"), { target: { value: "High" } });
    expect(within(dialog).getByText("Kosongkan kalau berlaku untuk semua tipe.")).toBeInTheDocument();
    await userEvent.click(box(dialog, "API"));
    await userEvent.click(box(dialog, "Web"));
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(api.createCatalog.mock.calls[0]![0]).toMatchObject({ asset_types: ["web", "api"] });
  });

  it("edit menampilkan centang tersimpan dan mengirim daftar kosong bila semua dilepas", async () => {
    await mount("tech_lead");
    await userEvent.click(screen.getByRole("button", { name: "Edit SQL Injection" }));
    const dialog = screen.getByRole("dialog");
    expect(box(dialog, "Web")).toBeChecked();
    expect(box(dialog, "API")).toBeChecked();
    expect(box(dialog, "Mobile")).not.toBeChecked();
    await userEvent.click(box(dialog, "Web"));
    await userEvent.click(box(dialog, "API"));
    save(dialog);
    await waitFor(() => expect(api.updateCatalog).toHaveBeenCalled());
    expect(api.updateCatalog.mock.calls[0]![1]).toMatchObject({ asset_types: [] });
  });
});
