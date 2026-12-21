import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateFinding } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { pickOnlyRowAction } from "@/shared/testing/row-actions";
import { FindingsPanel } from "./findings-panel";

// Judul temuan sekaligus pilihan katalog: daftar saran menggantikan dropdown Category.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
const nameBox = () => screen.getByRole("combobox", { name: /^(Vulnerability Name|Finding title)$/ });
const pick = (name: RegExp) => { fireEvent.click(nameBox()); fireEvent.click(within(screen.getByRole("listbox", { name: "From catalog" })).getByRole("option", { name })); };
const linkedName = () => screen.queryByRole("group", { name: "Catalog link" })?.querySelector("[data-slot='catalog-link-name']")?.textContent ?? "No category";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  updateFinding: vi.fn(),
  listFindings: vi.fn().mockResolvedValue([]),
}));

// Daftar katalog sengaja ditahan sampai tes melepasnya: bug ini hanya muncul saat katalog datang sesudah form terbuka.
let releaseCatalog: (items: unknown[]) => void = () => {};
vi.mock("@/entities/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/catalog")>()),
  listCatalog: vi.fn(() => new Promise((resolve) => { releaseCatalog = resolve; })),
}));

const entry = (vulna_id: number, title: string, severity = "Medium") => ({ vulna_id, title, severity, status: "approved" });
const CATALOG = [entry(1, "SQL Injection", "Critical"), entry(4, "Weak Password Policy"), entry(5, "Sensitive Data Stored Insecurely")];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
});
afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

async function openEdit(catalogId: number | null, extra: Record<string, unknown> = {}) {
  useSession.setState({ user: sessionUserFor("tech_lead", 2) });
  const project: ProjectDetail = {
    project_id: 5, project_name: "HRIS", client_name: "Client", pm_id: 7, total_mandays: 0, projected_mandays: 0,
    status: { status_process_id: 1, status_name: "Done" },
    assets: [{ assets_id: 8, asset_name: "Web", asset_type: "web", mandays: 1, project_id: 5 }],
    mandays: [], resources: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 5], [{
    vulna_id: 13, project_id: 5, asset_id: 8, pentester_id: 5, catalog_vulna_id: catalogId,
    custom_title: "Weak Password Policy", severity: "Medium", status: "open", finding_code: "P5-M-001", ...extra,
  }]);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await pickOnlyRowAction("Edit");
  return client;
}

async function loadCatalog(items: unknown[] = CATALOG) {
  await act(async () => releaseCatalog(items));
  // Saran baru ada sesudah React Query memberi tahu komponennya, jadi tunggu sampai daftarnya tampil.
  fireEvent.click(nameBox());
  await screen.findByRole("listbox", { name: "From catalog" });
}
const save = () => fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
const sent = () => vi.mocked(updateFinding).mock.calls.at(-1)![1] as Record<string, unknown>;

describe("edit temuan: dropdown Category saat katalog dimuat belakangan", () => {
  it("tetap menampilkan category milik temuan setelah daftar katalog datang", async () => {
    await openEdit(4);
    expect(linkedName()).toBe("Catalog entry (#4)");
    await loadCatalog();
    await waitFor(() => expect(linkedName()).toBe("Weak Password Policy (Medium)"));
  });

  it("menyimpan tanpa menyentuh category tidak mengirim catalog_vulna_id", async () => {
    await openEdit(4);
    await loadCatalog();
    save();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    expect(sent().catalog_vulna_id).toBeUndefined();
  });

  it("category yang tidak ada di daftar disetujui tetap tampil sebagai category saat ini", async () => {
    await openEdit(7);
    await loadCatalog();
    expect(linkedName()).toBe("Catalog entry (#7)");
  });

  it("mengganti category mengirim id baru dan pilihan itu bertahan saat katalog dimuat ulang", async () => {
    const client = await openEdit(4);
    await loadCatalog();
    pick(/Sensitive Data/);
    act(() => client.setQueryData(["catalog", "approved"], [entry(9, "Entri baru"), ...CATALOG]));
    fireEvent.click(nameBox());
    await waitFor(() => expect(screen.getByRole("option", { name: /Entri baru/ })).toBeInTheDocument());
    expect(linkedName()).toBe("Sensitive Data Stored Insecurely (Medium)");
    save();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    expect(sent().catalog_vulna_id).toBe(5);
  });

  it("temuan tanpa category tetap Tanpa category", async () => {
    await openEdit(null);
    await loadCatalog();
    expect(linkedName()).toBe("No category");
    save();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    expect(sent().catalog_vulna_id).toBeUndefined();
  });
});

describe("edit temuan: Category mengikuti tipe asset", () => {
  const typed = [{ ...entry(1, "SQL Injection", "Critical"), asset_types: ["web"] }, { ...entry(5, "Penyimpanan tidak aman"), asset_types: ["mobile"] }];

  it("entri tipe lain tidak ditawarkan untuk asset web", async () => {
    await openEdit(1);
    await loadCatalog(typed);
    expect(screen.getByRole("option", { name: /SQL Injection/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Penyimpanan tidak aman/ })).not.toBeInTheDocument();
    expect(linkedName()).toBe("SQL Injection (Critical)");
  });

  it("category terpasang yang tidak ada di daftar tampil dengan judul dari temuannya", async () => {
    await openEdit(5, { catalog_vulna: { vulna_id: 5, title: "Penyimpanan tidak aman", severity: "Medium" } });
    await loadCatalog(typed);
    expect(linkedName()).toBe("Penyimpanan tidak aman (Medium)");
  });
});
