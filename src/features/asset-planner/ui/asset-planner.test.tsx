import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";
import { pickRowAction, rowActionLabels } from "@/shared/testing/row-actions";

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

const saveAsset = (u: ReturnType<typeof userEvent.setup>) => u.click(screen.getByRole("button", { name: "Save asset" }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const noRequests = () => expect(Object.values(api).every((f) => f.mock.calls.length === 0)).toBe(true);
const withAssets = (assets: object[], extra: object = {}) => ({ ...project, assets, ...extra }) as unknown as ProjectDetail;
const asset = (assets_id: number, asset_name: string, mandays: number) => ({ assets_id, asset_name, asset_type: "web", mandays, project_id: 10 });

async function newAsset(u: ReturnType<typeof userEvent.setup>, name: string, mandays: string) {
  await u.click(screen.getByRole("button", { name: /Add asset/ }));
  await u.type(screen.getByLabelText("Asset name"), name);
  await u.type(screen.getByLabelText("Asset mandays"), mandays);
}

describe("AssetPlanner", () => {
  it("alur spesifikasi: asset mobile 20 md, 2 pentester => 10 md masing-masing, disimpan langsung dari popup", async () => {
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
    noRequests();

    await saveAsset(u);
    await waitFor(() => expect(api.createMandays).toHaveBeenCalledTimes(2));
    expect(api.createAsset).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ asset_name: "Mobile App", asset_type: "mobile", mandays: 20, attributes: { platform: "android", package: "id.contoh.mobile" } }),
    );
    expect(api.createMandays).toHaveBeenNthCalledWith(
      1,
      10,
      expect.objectContaining({ asset_id: 99, pentester_id: 5, allocated_mandays: 10, start_date: "2026-11-16", end_date: "2026-12-11" }),
    );
    expect(api.createMandays).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({ pentester_id: 7, allocated_mandays: 10 }));
    await closed();
  });

  it("halaman tidak punya tombol Save atau Discard: semua disimpan lewat popup", async () => {
    await mount(withAssets([asset(1, "Lama", 5)]));
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Discard changes" })).not.toBeInTheDocument();
    expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
  });

  it("PM mengatur manual: 11 md => 5 + 6 diterima; 5 + 7 ditolak (melebihi asset) tanpa request ke BE", async () => {
    const u = userEvent.setup();
    await mount();
    await newAsset(u, "Web Portal", "11");
    const selectAdd = await screen.findByLabelText("Add pentester");
    await u.selectOptions(selectAdd, "5");
    await u.selectOptions(selectAdd, "7");
    expect(screen.getByLabelText("Pentester mandays 1")).toHaveAttribute("placeholder", "5.5");

    await u.type(screen.getByLabelText("Pentester mandays 1"), "5");
    await u.type(screen.getByLabelText("Pentester mandays 2"), "7");
    expect(screen.getByText(/Allocated 12 of 11 md · over 1 md/)).toBeInTheDocument();

    await saveAsset(u);
    expect(await screen.findByText(/Total pentester mandays \(12 md\) exceed the asset mandays \(11 md\)/)).toBeInTheDocument();
    noRequests();

    await u.clear(screen.getByLabelText("Pentester mandays 2"));
    await u.type(screen.getByLabelText("Pentester mandays 2"), "6");
    expect(screen.getByText(/Allocated 11 of 11 md/)).toBeInTheDocument();

    await saveAsset(u);
    await waitFor(() => expect(api.createMandays).toHaveBeenCalledTimes(2));
    expect(api.createMandays).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({ pentester_id: 5, allocated_mandays: 5 }));
    expect(api.createMandays).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({ pentester_id: 7, allocated_mandays: 6 }));
  });

  it("isian tidak valid: pesan tampil di popup, tidak ada request ke BE", async () => {
    const u = userEvent.setup();
    await mount();
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    await u.type(screen.getByLabelText("IP address"), "2121");
    await saveAsset(u);
    const alert = await screen.findByText("Check these fields");
    const box = alert.closest("[role=alert]") ?? alert.parentElement!;
    expect(within(box as HTMLElement).getByText(/Asset name is required/)).toBeInTheDocument();
    expect(within(box as HTMLElement).getByText(/Asset mandays must be more than 0/)).toBeInTheDocument();
    expect(within(box as HTMLElement).getByText(/Invalid IP address/)).toBeInTheDocument();
    noRequests();
  });

  it("Cancel menutup popup tanpa menyentuh BE", async () => {
    const u = userEvent.setup();
    await mount();
    await newAsset(u, "Asset Baru", "5");
    await u.click(screen.getByRole("button", { name: "Cancel" }));
    await closed();
    expect(screen.queryByText("Asset Baru")).toBeNull();
    noRequests();
  });

  it("tanpa hak assign (mis. super admin) hanya ada isian asset, tanpa baris assign pentester", async () => {
    const u = userEvent.setup();
    await mount(project, false);
    await u.click(screen.getByRole("button", { name: /Add asset/ }));
    expect(screen.queryByLabelText("Add pentester")).toBeNull();
  });

  it("hapus asset minta konfirmasi dulu, lalu langsung dihapus di BE", async () => {
    const u = userEvent.setup();
    await mount(withAssets([asset(1, "Lama", 5)]));
    await pickRowAction("asset Lama", "Delete");
    let confirm = await screen.findByRole("dialog", { name: "Delete asset?" });
    expect(confirm).toHaveTextContent("Lama");
    await u.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await closed();
    noRequests();

    await pickRowAction("asset Lama", "Delete");
    confirm = await screen.findByRole("dialog", { name: "Delete asset?" });
    await u.click(within(confirm).getByRole("button", { name: "Delete asset" }));
    await waitFor(() => expect(api.deleteAsset).toHaveBeenCalledWith(1));
    await closed();
  });

  it("gagal menghapus: pesan tampil di popup konfirmasi", async () => {
    const u = userEvent.setup();
    api.deleteAsset.mockRejectedValue(new Error("This asset has findings."));
    await mount(withAssets([asset(1, "Lama", 5)]));
    await pickRowAction("asset Lama", "Delete");
    const confirm = await screen.findByRole("dialog", { name: "Delete asset?" });
    await u.click(within(confirm).getByRole("button", { name: "Delete asset" }));
    expect(await within(confirm).findByText("This asset has findings.")).toBeInTheDocument();
  });

  it("server mengubah asset yang sedang dibuka: Save asset dikunci supaya perubahan orang lain tidak tertimpa", async () => {
    const u = userEvent.setup();
    const m = await mount(withAssets([asset(1, "Dari Server", 5)]));
    await pickRowAction("asset Dari Server", "Edit");
    await u.type(screen.getByLabelText("Asset name"), " saya ubah");

    m.update(withAssets([asset(1, "Diubah Orang Lain", 5)]));
    expect(await screen.findByText(/changed on the server while you were editing/)).toBeInTheDocument();
    expect(screen.getByLabelText("Asset name")).toHaveValue("Dari Server saya ubah");
    expect(screen.getByRole("button", { name: "Save asset" })).toBeDisabled();

    await u.click(screen.getByRole("button", { name: "Cancel" }));
    await pickRowAction("asset Diubah Orang Lain", "Edit");
    expect(screen.getByLabelText("Asset name")).toHaveValue("Diubah Orang Lain");
    expect(screen.getByRole("button", { name: "Save asset" })).toBeEnabled();
    noRequests();
  });

  it("mengubah asset yang ada lewat popup langsung mengirim update", async () => {
    const u = userEvent.setup();
    await mount(withAssets([asset(1, "Web Portal", 5)]));
    await pickRowAction("asset Web Portal", "Edit");
    expect(screen.getByRole("heading", { name: "Edit asset Web Portal" })).toBeInTheDocument();
    const nameInput = screen.getByLabelText("Asset name");
    expect(nameInput).toHaveValue("Web Portal");
    await u.clear(nameInput);
    await u.type(nameInput, "Web Portal V2");
    await saveAsset(u);
    await waitFor(() => expect(api.updateAsset).toHaveBeenCalledWith(1, expect.objectContaining({ asset_name: "Web Portal V2", mandays: 5 })));
    expect(api.createAsset).not.toHaveBeenCalled();
    await closed();
  });

  it("jatah proyek sudah terlampaui: asset masih boleh dikurangi satu per satu, tidak boleh ditambah", async () => {
    const u = userEvent.setup();
    await mount(withAssets([asset(1, "Satu", 15), asset(2, "Dua", 10)], { projected_mandays: 20 }));
    await pickRowAction("asset Satu", "Edit");
    await u.clear(screen.getByLabelText("Asset mandays"));
    await u.type(screen.getByLabelText("Asset mandays"), "16");
    await saveAsset(u);
    expect(await screen.findByText(/Total asset mandays \(26 md\) exceed project mandays \(20 md\)/)).toBeInTheDocument();
    noRequests();

    await u.clear(screen.getByLabelText("Asset mandays"));
    await u.type(screen.getByLabelText("Asset mandays"), "12");
    await saveAsset(u);
    await waitFor(() => expect(api.updateAsset).toHaveBeenCalledWith(1, expect.objectContaining({ mandays: 12 })));
  });

  it("gagal sebelum ada yang tersimpan: popup tetap terbuka dengan isiannya", async () => {
    const u = userEvent.setup();
    api.createAsset.mockRejectedValue(new Error("Asset name already used."));
    await mount();
    await newAsset(u, "Kembar", "5");
    await saveAsset(u);
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("Asset name already used.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Asset name")).toHaveValue("Kembar");
  });

  it("gagal di tengah jalan: popup ditutup dan halaman menjelaskan apa yang sudah tersimpan, supaya asset tidak dibuat dua kali", async () => {
    const u = userEvent.setup();
    api.createMandays.mockRejectedValue(new Error("Pentester is on another project."));
    await mount();
    await newAsset(u, "Setengah", "5");
    await u.selectOptions(await screen.findByLabelText("Add pentester"), "5");
    await saveAsset(u);
    expect(await screen.findByText(/Pentester is on another project\. Stopped at step 2 of 2; 1 earlier change is already saved/)).toBeInTheDocument();
    await closed();
  });

  it("pentester baru di luar project.resources didaftarkan lewat addResources sebelum createMandays", async () => {
    const u = userEvent.setup();
    await mount({ ...project, resources: [], assets: [], mandays: [] } as unknown as ProjectDetail);
    await newAsset(u, "API Gateway", "5");
    const selectAdd = await screen.findByLabelText("Add pentester");
    await waitFor(() => expect(within(selectAdd).getByRole("option", { name: "Budi" })).toBeInTheDocument());
    await u.selectOptions(selectAdd, "5");
    await saveAsset(u);
    await waitFor(() => expect(api.addResources).toHaveBeenCalledWith(10, [5]));
    await waitFor(() => expect(api.createMandays).toHaveBeenCalledWith(10, expect.objectContaining({ asset_id: 99, pentester_id: 5, allocated_mandays: 5 })));
  });
});

describe("Technical Writer lewat popup", () => {
  const writer = (resource_id: number, id: number, name: string) => ({
    resource_id,
    user_id: id,
    user: { user_id: id, full_name: name, sys_user_id: id, sys_user: { sys_user_id: id, username: name, email: "", role_id: 5, role: { role_id: 5, role_name: "technical_writer" } } },
  });
  const open = async (u: ReturnType<typeof userEvent.setup>) => {
    await u.click(screen.getByRole("button", { name: "Edit Technical Writer" }));
    return screen.findByRole("dialog", { name: "Assign Technical Writer" });
  };

  it("dipilih di popup lalu langsung disimpan", async () => {
    const u = userEvent.setup();
    await mount();
    expect(screen.getByText("No Technical Writer yet")).toBeInTheDocument();
    const dialog = await open(u);
    await u.click(await within(dialog).findByRole("checkbox", { name: "Eka Putri" }));
    expect(api.addResources).not.toHaveBeenCalled();
    await u.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.addResources).toHaveBeenCalledWith(10, [8]));
    await closed();
  });

  it("melepas writer yang tersimpan mengirim removeResource; Cancel tidak mengirim apa pun", async () => {
    const u = userEvent.setup();
    await mount({ ...project, resources: [...project.resources, writer(9, 8, "Eka Putri")] } as unknown as ProjectDetail);
    let dialog = await open(u);
    await u.click(within(dialog).getByRole("checkbox", { name: "Eka Putri" }));
    await u.click(within(dialog).getByRole("button", { name: "Cancel" }));
    noRequests();

    dialog = await open(u);
    expect(within(dialog).getByRole("checkbox", { name: "Eka Putri" })).toBeChecked();
    await u.click(within(dialog).getByRole("checkbox", { name: "Eka Putri" }));
    await u.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.removeResource).toHaveBeenCalledWith(10, 9));
    expect(api.addResources).not.toHaveBeenCalled();
  });

  it("tanpa hak melepas, writer yang tersimpan terkunci di popup", async () => {
    const u = userEvent.setup();
    await mount({ ...project, resources: [...project.resources, writer(9, 8, "Eka Putri")] } as unknown as ProjectDetail, true, { canUnassign: false });
    const dialog = await open(u);
    expect(within(dialog).getByRole("checkbox", { name: "Eka Putri" })).toBeDisabled();
  });
});

describe("AssetPlanner ikut hak akses", () => {
  const saved = { ...project, assets: [{ assets_id: 1, asset_name: "Lama", asset_type: "web", mandays: 5, project_id: 10 }] } as unknown as ProjectDetail;

  it("tanpa hak create tidak ada Add asset, tanpa hak delete asset tersimpan tidak bisa dihapus", async () => {
    await mount(saved, true, { canAdd: false, canDelete: false });
    await screen.findByRole("button", { name: "Actions for asset Lama" });
    expect(screen.queryByRole("button", { name: "Add asset" })).not.toBeInTheDocument();
    expect(await rowActionLabels("asset Lama")).toEqual(["Edit"]);
  });

  it("tanpa hak update dan delete jadwal, penugasan tersimpan tidak bisa diubah atau dilepas, isi asset juga terkunci", async () => {
    const assigned = {
      ...saved,
      mandays: [{ mandays_id: 31, asset_id: 1, pentester_id: 5, allocated_mandays: 5, start_date: "2026-11-16", end_date: "2026-12-11" }],
    } as unknown as ProjectDetail;
    await mount(assigned, true, { canEdit: false, canReschedule: false, canUnassign: false });
    await screen.findByRole("button", { name: "Actions for asset Lama" });
    await pickRowAction("asset Lama", "Edit");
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
    expect(await rowActionLabels("asset Lama")).not.toContain("Edit");
  });
});
