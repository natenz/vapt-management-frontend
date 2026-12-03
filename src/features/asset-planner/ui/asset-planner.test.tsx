import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";

const api = vi.hoisted(() => ({
  createAsset: vi.fn(),
  updateAsset: vi.fn(),
  deleteAsset: vi.fn(),
  createMandays: vi.fn(),
  updateMandays: vi.fn(),
  deleteMandays: vi.fn(),
  addResources: vi.fn(),
  removeResource: vi.fn(),
}));
const userApi = vi.hoisted(() => ({
  listUsers: vi.fn(),
}));
vi.mock("@/entities/project", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/project")>();
  return {
    ...actual,
    ...api,
  };
});
vi.mock("@/entities/user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/user")>();
  return {
    ...actual,
    ...userApi,
  };
});

const user = (id: number, name: string) => ({
  user_id: id,
  full_name: name,
  sys_user_id: id,
  sys_user: {
    sys_user_id: id,
    username: name.toLowerCase(),
    email: "",
    role_id: 4,
    role: { role_id: 4, role_name: "pentester" },
    profile: { user_id: id, full_name: name },
  },
});
const project = {
  project_id: 10,
  project_name: "tes",
  client_name: "x",
  total_mandays: 0,
  pm_id: 4,
  start_date: "2026-11-16T00:00:00Z",
  end_date: "2026-12-11T00:00:00Z",
  status: { status_process_id: 2, status_name: "Scoping" },
  assets: [],
  mandays: [],
  resources: [
    { resource_id: 1, user_id: 5, user: user(5, "Budi") },
    { resource_id: 2, user_id: 7, user: user(7, "Dimas") },
  ],
} as unknown as ProjectDetail;

async function mount(p = project, canAssign = true) {
  const { AssetPlanner } = await import("./asset-planner");
  const ui = (proj: ProjectDetail) => (
    <QueryClientProvider client={client}>
      <AssetPlanner project={proj} canAssign={canAssign} />
    </QueryClientProvider>
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const r = render(ui(p));
  return { ...r, update: (next: ProjectDetail) => r.rerender(ui(next)) };
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.createAsset.mockResolvedValue({ assets_id: 99 });
  api.createMandays.mockResolvedValue({});
  api.addResources.mockResolvedValue([]);
  api.removeResource.mockResolvedValue({});
  userApi.listUsers.mockImplementation(async (q?: { role?: string }) => {
    if (q?.role === "technical_writer") {
      return [
        {
          sys_user_id: 8,
          username: "writer.eka",
          email: "",
          role_id: 5,
          role: { role_id: 5, role_name: "technical_writer" },
          profile: { user_id: 8, full_name: "Eka Putri" },
        },
      ];
    }
    if (q?.role === "pentester") {
      return [
        {
          sys_user_id: 5,
          username: "pentester.budi",
          email: "",
          role_id: 4,
          role: { role_id: 4, role_name: "pentester" },
          profile: { user_id: 5, full_name: "Budi" },
        },
        {
          sys_user_id: 7,
          username: "pentester.dimas",
          email: "",
          role_id: 4,
          role: { role_id: 4, role_name: "pentester" },
          profile: { user_id: 7, full_name: "Dimas" },
        },
      ];
    }
    return [];
  });
});

describe("AssetPlanner", () => {
  it("alur spesifikasi: asset mobile 20 md muncul sebagai draf, 2 pentester => 10 md masing-masing, BE baru disentuh saat Simpan", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("Nama asset"), "Mobile App");
    await u.selectOptions(screen.getByLabelText("Tipe asset"), "mobile");
    await u.selectOptions(screen.getByLabelText("Platform mobile"), "android");
    await u.type(screen.getByLabelText("Package / Bundle ID"), "id.contoh.mobile");
    await u.type(screen.getByLabelText("Mandays asset"), "20");

    const selectAdd = await screen.findByLabelText("Tambah pentester");
    await u.selectOptions(selectAdd, "5");
    expect(screen.getByLabelText("Mandays pentester 1")).toHaveAttribute("placeholder", "20");
    await u.selectOptions(selectAdd, "7");
    expect(screen.getByLabelText("Mandays pentester 1")).toHaveAttribute("placeholder", "10");
    expect(screen.getByLabelText("Mandays pentester 2")).toHaveAttribute("placeholder", "10");
    expect(screen.getByLabelText("Mandays pentester 1")).toHaveValue(null);
    expect(api.createAsset).not.toHaveBeenCalled();

    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));

    expect(screen.getByText("draf")).toBeInTheDocument();
    expect(screen.getByText(/Ada perubahan yang belum disimpan/)).toBeInTheDocument();
    expect(screen.getByText("Mobile App")).toBeInTheDocument();
    expect(screen.getByText("Budi")).toBeInTheDocument();
    expect(screen.getByText("Dimas")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(api.createMandays).toHaveBeenCalledTimes(2));
    expect(api.createAsset).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ asset_name: "Mobile App", asset_type: "mobile", mandays: 20, attributes: { platform: "android", package: "id.contoh.mobile" } }),
    );
    expect(api.createMandays).toHaveBeenNthCalledWith(
      1,
      10,
      expect.objectContaining({
        asset_id: 99,
        pentester_id: 5,
        allocated_mandays: 10,
        start_date: "2026-11-16",
        end_date: "2026-12-11",
      }),
    );
    expect(api.createMandays).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({ pentester_id: 7, allocated_mandays: 10 }));
  });

  it("PM mengatur manual: 11 md => 5 + 6 diterima; 5 + 7 ditolak (melebihi asset) tanpa request ke BE", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("Nama asset"), "Web Portal");
    await u.type(screen.getByLabelText("Mandays asset"), "11");
    const selectAdd = await screen.findByLabelText("Tambah pentester");
    await u.selectOptions(selectAdd, "5");
    await u.selectOptions(selectAdd, "7");
    expect(screen.getByLabelText("Mandays pentester 1")).toHaveAttribute("placeholder", "5.5");

    await u.type(screen.getByLabelText("Mandays pentester 1"), "5");
    await u.type(screen.getByLabelText("Mandays pentester 2"), "7");
    expect(screen.getByText(/Dialokasikan 12 dari 11 md · lebih 1 md/)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    expect(await screen.findByText(/Total mandays pentester \(12 md\) melebihi mandays asset \(11 md\)/)).toBeInTheDocument();
    expect(api.createAsset).not.toHaveBeenCalled();

    await u.clear(screen.getByLabelText("Mandays pentester 2"));
    await u.type(screen.getByLabelText("Mandays pentester 2"), "6");
    expect(screen.getByText(/Dialokasikan 11 dari 11 md/)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    expect(screen.getByText("Web Portal")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(api.createMandays).toHaveBeenCalledTimes(2));
    expect(api.createMandays).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({ pentester_id: 5, allocated_mandays: 5 }));
    expect(api.createMandays).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({ pentester_id: 7, allocated_mandays: 6 }));
  });

  it("isian tidak valid: pesan Indonesia, tidak ada request ke BE", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("IP address"), "2121");
    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    const alert = await screen.findByText("Periksa isian berikut");
    const box = alert.closest("[role=alert]") ?? alert.parentElement!;
    expect(within(box as HTMLElement).getByText(/Nama asset wajib diisi/)).toBeInTheDocument();
    expect(within(box as HTMLElement).getByText(/Mandays asset harus lebih dari 0/)).toBeInTheDocument();
    expect(within(box as HTMLElement).getByText(/IP address tidak valid/)).toBeInTheDocument();
    expect(api.createAsset).not.toHaveBeenCalled();
  });

  it("Batalkan perubahan membuang draf tanpa menyentuh BE", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("Nama asset"), "Asset Baru");
    await u.type(screen.getByLabelText("Mandays asset"), "5");
    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    expect(screen.getByText("Asset Baru")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Batalkan perubahan" }));
    expect(screen.queryByText("Asset Baru")).toBeNull();
    expect(Object.values(api).every((f) => f.mock.calls.length === 0)).toBe(true);
  });

  it("tanpa hak assign (mis. super admin) hanya ada tabel asset, tanpa baris assign pentester", async () => {
    const u = userEvent.setup();
    await mount(project, false);
    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    expect(screen.queryByLabelText("Tambah pentester")).toBeNull();
  });

  it("asset tersimpan dihapus: ditandai dulu, baru dihapus di BE saat Simpan", async () => {
    const u = userEvent.setup();
    const p = {
      ...project,
      assets: [{ assets_id: 1, asset_name: "Lama", asset_type: "web", mandays: 5, project_id: 10 }],
      mandays: [],
    } as unknown as ProjectDetail;
    await mount(p);
    await u.click(screen.getByRole("button", { name: "Hapus asset Lama" }));
    expect(api.deleteAsset).not.toHaveBeenCalled();
    expect(screen.getByText(/akan dihapus saat disimpan/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(api.deleteAsset).toHaveBeenCalledWith(1));
  });

  it("server berubah SAAT user mengedit: draf tidak ditimpa, Simpan dikunci, ada peringatan; tanpa suntingan data server langsung diikuti", async () => {
    const u = userEvent.setup();
    const m = await mount();
    const withAsset = (name: string) =>
      ({
        ...project,
        assets: [{ assets_id: 1, asset_name: name, asset_type: "web", mandays: 5, project_id: 10 }],
      }) as unknown as ProjectDetail;

    m.update(withAsset("Dari Server"));
    expect(await screen.findByText("Dari Server")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("Nama asset"), "Draf Saya");
    await u.type(screen.getByLabelText("Mandays asset"), "5");
    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    expect(screen.getByText("Draf Saya")).toBeInTheDocument();

    m.update(withAsset("Diubah Orang Lain"));
    expect(await screen.findByText(/Data proyek di server berubah/)).toBeInTheDocument();
    expect(screen.getByText("Draf Saya")).toBeInTheDocument();
    expect(screen.queryByText("Diubah Orang Lain")).toBeNull();
    expect(screen.getByRole("button", { name: "Simpan" })).toBeDisabled();

    await u.click(screen.getByRole("button", { name: /Buang draf dan muat ulang/ }));
    expect(await screen.findByText("Diubah Orang Lain")).toBeInTheDocument();
    expect(screen.queryByText("Draf Saya")).toBeNull();
  });

  it("ada draf belum disimpan => beforeunload aktif; tanpa draf => tidak", async () => {
    const u = userEvent.setup();
    const add = vi.spyOn(window, "addEventListener");
    await mount();
    expect(add.mock.calls.filter((c) => c[0] === "beforeunload")).toHaveLength(0);
    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("Nama asset"), "Asset Baru");
    await u.type(screen.getByLabelText("Mandays asset"), "5");
    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    expect(add.mock.calls.filter((c) => c[0] === "beforeunload")).toHaveLength(1);
    add.mockRestore();
  });

  it("PM dapat menambah Technical Writer lewat Assign Technical Writer dan tersimpan saat Simpan ditekan", async () => {
    const u = userEvent.setup();
    await mount();

    const twSelect = await screen.findByLabelText("Tambah Technical Writer");
    await waitFor(() => expect(within(twSelect).getByRole("option", { name: "Eka Putri" })).toBeInTheDocument());
    await u.selectOptions(twSelect, "8");

    expect(screen.getByText("Eka Putri")).toBeInTheDocument();
    expect(api.addResources).not.toHaveBeenCalled();

    await u.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(api.addResources).toHaveBeenCalledWith(10, [8]));
  });

  it("dapat mengubah asset yang ada lewat modal Ubah asset", async () => {
    const u = userEvent.setup();
    const p = {
      ...project,
      assets: [{ assets_id: 1, asset_name: "Web Portal", asset_type: "web", mandays: 5, project_id: 10 }],
      mandays: [],
    } as unknown as ProjectDetail;
    await mount(p);

    expect(screen.getByText("Web Portal")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Ubah asset Web Portal" }));

    expect(screen.getByRole("heading", { name: "Ubah asset Web Portal" })).toBeInTheDocument();
    const nameInput = screen.getByLabelText("Nama asset");
    expect(nameInput).toHaveValue("Web Portal");

    await u.clear(nameInput);
    await u.type(nameInput, "Web Portal V2");
    await u.click(screen.getByRole("button", { name: "Terapkan perubahan" }));

    expect(screen.getByText("Web Portal V2")).toBeInTheDocument();
    expect(screen.queryByText("Web Portal")).toBeNull();
  });

  it("pentester baru di luar project.resources otomatis didaftarkan via addResources sebelum createMandays saat Simpan", async () => {
    const u = userEvent.setup();
    const projectTanpaResource = {
      ...project,
      resources: [],
      assets: [],
      mandays: [],
    } as unknown as ProjectDetail;
    await mount(projectTanpaResource);

    await u.click(screen.getByRole("button", { name: /Tambah asset/ }));
    await u.type(screen.getByLabelText("Nama asset"), "API Gateway");
    await u.type(screen.getByLabelText("Mandays asset"), "5");

    const selectAdd = await screen.findByLabelText("Tambah pentester");
    await waitFor(() => expect(within(selectAdd).getByRole("option", { name: "Budi" })).toBeInTheDocument());
    await u.selectOptions(selectAdd, "5");

    await u.click(screen.getByRole("button", { name: /Tambahkan ke daftar/ }));
    expect(screen.getByText("API Gateway")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(api.addResources).toHaveBeenCalledWith(10, [5]));
    expect(api.createMandays).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ asset_id: 99, pentester_id: 5, allocated_mandays: 5 }),
    );
  });
});
