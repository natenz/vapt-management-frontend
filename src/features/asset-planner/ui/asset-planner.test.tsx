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

type Rights = { canAdd?: boolean; canEdit?: boolean; canDelete?: boolean; canReschedule?: boolean; canUnassign?: boolean };

async function mount(p = project, canAssign = true, rights: Rights = {}) {
  const { AssetPlanner } = await import("./asset-planner");
  const ui = (proj: ProjectDetail) => (
    <QueryClientProvider client={client}>
      <AssetPlanner project={proj} canAssign={canAssign} {...rights} />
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
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("Asset name"), "Mobile App");
    await u.selectOptions(screen.getByLabelText("Asset type"), "mobile");
    await u.selectOptions(screen.getByLabelText("Mobile platform"), "android");
    await u.type(screen.getByLabelText("Package / Bundle ID"), "id.contoh.mobile");
    await u.type(screen.getByLabelText("Asset mandays"), "20");

    const selectAdd = await screen.findByLabelText("Add pentester");
    await u.selectOptions(selectAdd, "5");
    expect(screen.getByLabelText("Pentester mandays 1")).toHaveAttribute("placeholder", "20");
    await u.selectOptions(selectAdd, "7");
    expect(screen.getByLabelText("Pentester mandays 1")).toHaveAttribute("placeholder", "10");
    expect(screen.getByLabelText("Pentester mandays 2")).toHaveAttribute("placeholder", "10");
    expect(screen.getByLabelText("Pentester mandays 1")).toHaveValue(null);
    expect(api.createAsset).not.toHaveBeenCalled();

    await u.click(screen.getByRole("button", { name: /Add to list/ }));

    expect(screen.getByText("draft")).toBeInTheDocument();
    expect(screen.getByText(/There are unsaved changes/)).toBeInTheDocument();
    expect(screen.getByText("Mobile App")).toBeInTheDocument();
    expect(screen.getByText("Budi")).toBeInTheDocument();
    expect(screen.getByText("Dimas")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Save" }));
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
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("Asset name"), "Web Portal");
    await u.type(screen.getByLabelText("Asset mandays"), "11");
    const selectAdd = await screen.findByLabelText("Add pentester");
    await u.selectOptions(selectAdd, "5");
    await u.selectOptions(selectAdd, "7");
    expect(screen.getByLabelText("Pentester mandays 1")).toHaveAttribute("placeholder", "5.5");

    await u.type(screen.getByLabelText("Pentester mandays 1"), "5");
    await u.type(screen.getByLabelText("Pentester mandays 2"), "7");
    expect(screen.getByText(/Allocated 12 of 11 md · over 1 md/)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    expect(await screen.findByText(/Total pentester mandays \(12 md\) exceed the asset mandays \(11 md\)/)).toBeInTheDocument();
    expect(api.createAsset).not.toHaveBeenCalled();

    await u.clear(screen.getByLabelText("Pentester mandays 2"));
    await u.type(screen.getByLabelText("Pentester mandays 2"), "6");
    expect(screen.getByText(/Allocated 11 of 11 md/)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    expect(screen.getByText("Web Portal")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.createMandays).toHaveBeenCalledTimes(2));
    expect(api.createMandays).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({ pentester_id: 5, allocated_mandays: 5 }));
    expect(api.createMandays).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({ pentester_id: 7, allocated_mandays: 6 }));
  });

  it("isian tidak valid: pesan Indonesia, tidak ada request ke BE", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("IP address"), "2121");
    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    const alert = await screen.findByText("Check these fields");
    const box = alert.closest("[role=alert]") ?? alert.parentElement!;
    expect(within(box as HTMLElement).getByText(/Asset name is required/)).toBeInTheDocument();
    expect(within(box as HTMLElement).getByText(/Asset mandays must be more than 0/)).toBeInTheDocument();
    expect(within(box as HTMLElement).getByText(/Invalid IP address/)).toBeInTheDocument();
    expect(api.createAsset).not.toHaveBeenCalled();
  });

  it("Batalkan perubahan membuang draf tanpa menyentuh BE", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("Asset name"), "Asset Baru");
    await u.type(screen.getByLabelText("Asset mandays"), "5");
    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    expect(screen.getByText("Asset Baru")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.queryByText("Asset Baru")).toBeNull();
    expect(Object.values(api).every((f) => f.mock.calls.length === 0)).toBe(true);
  });

  it("tanpa hak assign (mis. super admin) hanya ada tabel asset, tanpa baris assign pentester", async () => {
    const u = userEvent.setup();
    await mount(project, false);
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    expect(screen.queryByLabelText("Add pentester")).toBeNull();
  });

  it("asset tersimpan dihapus: ditandai dulu, baru dihapus di BE saat Simpan", async () => {
    const u = userEvent.setup();
    const p = {
      ...project,
      assets: [{ assets_id: 1, asset_name: "Lama", asset_type: "web", mandays: 5, project_id: 10 }],
      mandays: [],
    } as unknown as ProjectDetail;
    await mount(p);
    await u.click(screen.getByRole("button", { name: "Delete asset Lama" }));
    expect(api.deleteAsset).not.toHaveBeenCalled();
    expect(screen.getByText(/will be deleted on save/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Save" }));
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

    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("Asset name"), "Draf Saya");
    await u.type(screen.getByLabelText("Asset mandays"), "5");
    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    expect(screen.getByText("Draf Saya")).toBeInTheDocument();

    m.update(withAsset("Diubah Orang Lain"));
    expect(await screen.findByText(/project data on the server changed/)).toBeInTheDocument();
    expect(screen.getByText("Draf Saya")).toBeInTheDocument();
    expect(screen.queryByText("Diubah Orang Lain")).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await u.click(screen.getByRole("button", { name: /Discard draft and reload/ }));
    expect(await screen.findByText("Diubah Orang Lain")).toBeInTheDocument();
    expect(screen.queryByText("Draf Saya")).toBeNull();
  });

  it("ada draf belum disimpan => beforeunload aktif; tanpa draf => tidak", async () => {
    const u = userEvent.setup();
    const add = vi.spyOn(window, "addEventListener");
    await mount();
    expect(add.mock.calls.filter((c) => c[0] === "beforeunload")).toHaveLength(0);
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("Asset name"), "Asset Baru");
    await u.type(screen.getByLabelText("Asset mandays"), "5");
    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    expect(add.mock.calls.filter((c) => c[0] === "beforeunload")).toHaveLength(1);
    add.mockRestore();
  });

  it("PM dapat menambah Technical Writer lewat Assign Technical Writer dan tersimpan saat Simpan ditekan", async () => {
    const u = userEvent.setup();
    await mount();

    const twSelect = await screen.findByLabelText("Add Technical Writer");
    await waitFor(() => expect(within(twSelect).getByRole("option", { name: "Eka Putri" })).toBeInTheDocument());
    await u.selectOptions(twSelect, "8");

    expect(screen.getByText("Eka Putri")).toBeInTheDocument();
    expect(api.addResources).not.toHaveBeenCalled();

    await u.click(screen.getByRole("button", { name: "Save" }));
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
    await u.click(screen.getByRole("button", { name: "Edit asset Web Portal" }));

    expect(screen.getByRole("heading", { name: "Edit asset Web Portal" })).toBeInTheDocument();
    const nameInput = screen.getByLabelText("Asset name");
    expect(nameInput).toHaveValue("Web Portal");

    await u.clear(nameInput);
    await u.type(nameInput, "Web Portal V2");
    await u.click(screen.getByRole("button", { name: "Apply changes" }));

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

    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("Asset name"), "API Gateway");
    await u.type(screen.getByLabelText("Asset mandays"), "5");

    const selectAdd = await screen.findByLabelText("Add pentester");
    await waitFor(() => expect(within(selectAdd).getByRole("option", { name: "Budi" })).toBeInTheDocument());
    await u.selectOptions(selectAdd, "5");

    await u.click(screen.getByRole("button", { name: /Add to list/ }));
    expect(screen.getByText("API Gateway")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.addResources).toHaveBeenCalledWith(10, [5]));
    expect(api.createMandays).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ asset_id: 99, pentester_id: 5, allocated_mandays: 5 }),
    );
  });
});

describe("AssetPlanner ikut hak akses", () => {
  const saved = { ...project, assets: [{ assets_id: 1, asset_name: "Lama", asset_type: "web", mandays: 5, project_id: 10 }] } as unknown as ProjectDetail;

  it("tanpa hak create tidak ada Add asset, tanpa hak delete asset tersimpan tidak bisa dihapus", async () => {
    await mount(saved, true, { canAdd: false, canDelete: false });
    expect(await screen.findByRole("button", { name: "Edit asset Lama" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add asset" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete asset Lama" })).not.toBeInTheDocument();
  });

  it("tanpa hak update dan delete jadwal, penugasan tersimpan tidak bisa diubah atau dilepas, isi asset juga terkunci", async () => {
    const assigned = {
      ...saved,
      mandays: [{ mandays_id: 31, asset_id: 1, pentester_id: 5, allocated_mandays: 5, start_date: "2026-11-16", end_date: "2026-12-11" }],
    } as unknown as ProjectDetail;
    await mount(assigned, true, { canEdit: false, canReschedule: false, canUnassign: false });
    await userEvent.click(await screen.findByRole("button", { name: "Edit asset Lama" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText("Asset name")).toBeDisabled();
    expect(dialog.getByLabelText("Pentester mandays 1")).toBeDisabled();
    expect(dialog.getByLabelText("Pentester start 1")).toBeDisabled();
    expect(dialog.queryByRole("button", { name: "Remove pentester 1" })).not.toBeInTheDocument();
    // Menambah orang baru tetap bisa, dan baris barunya boleh diubah serta dilepas lagi.
    await userEvent.selectOptions(dialog.getByLabelText("Add pentester"), "7");
    expect(dialog.getByLabelText("Pentester mandays 2")).toBeEnabled();
    expect(dialog.getByRole("button", { name: "Remove pentester 2" })).toBeInTheDocument();
  });

  it("tanpa hak update asset dan tanpa hak assign, asset tersimpan tidak bisa dibuka untuk diubah", async () => {
    await mount(saved, false, { canEdit: false });
    expect(await screen.findByRole("button", { name: "Add asset" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit asset Lama" })).not.toBeInTheDocument();
  });
});
