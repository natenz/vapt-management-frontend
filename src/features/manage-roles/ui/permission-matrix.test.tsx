import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleDetail } from "@/entities/user";
import { ApiError } from "@/shared/api";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { PermissionMatrix } from "./permission-matrix";

const api = vi.hoisted(() => ({
  getRolePermissions: vi.fn(),
  listPermissionRoutes: vi.fn(),
  setRolePermissions: vi.fn(),
  updateRole: vi.fn(),
  deleteRole: vi.fn(),
  listMenus: vi.fn(),
  deleteMenu: vi.fn(),
}));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const superAdmin: RoleDetail = { role_id: 1, role_name: "super_admin", data_scope: "all", is_system: true, user_count: 1 };
const techLead: RoleDetail = { role_id: 2, role_name: "tech_lead", description: "Creates projects", data_scope: "all", is_system: true, user_count: 1 };
const auditor: RoleDetail = { role_id: 7, role_name: "Auditor", description: "Reads", data_scope: "all", is_system: false, user_count: 0 };

const rights = (menu_key: string, menu_name: string, letters: string) => ({
  menu_key,
  menu_name,
  can_read: letters.includes("R"),
  can_create: letters.includes("C"),
  can_update: letters.includes("U"),
  can_delete: letters.includes("D"),
  can_approve: letters.includes("A"),
  can_print: letters.includes("P"),
});
const matrix = (dashboard: string, projects: string, catalog: string, users: string, roles: string) => [
  rights("dashboard", "Dashboard", dashboard),
  rights("projects", "Projects", projects),
  rights("catalog", "Catalog", catalog),
  rights("users", "Users", users),
  rights("roles", "Role Permissions", roles),
];
const permissions: Record<number, ReturnType<typeof matrix>> = {
  1: matrix("R", "", "", "RCUD", "RCUD"),
  2: matrix("R", "RCUDA", "RCD", "", ""),
  7: matrix("R", "R", "R", "", ""),
};
const routes = [
  { method: "GET", path: "/projects", menu_key: "projects", action: "read" },
  { method: "GET", path: "/catalog-vulnas", menu_key: "catalog", action: "read" },
  { method: "POST", path: "/catalog-vulnas", menu_key: "catalog", action: "create" },
  { method: "GET", path: "/users", menu_key: "users", action: "read" },
];

beforeEach(() => {
  api.getRolePermissions.mockReset().mockImplementation(async (id: number) => permissions[id]);
  api.listPermissionRoutes.mockReset().mockResolvedValue(routes);
  api.setRolePermissions.mockReset().mockResolvedValue([]);
  api.updateRole.mockReset().mockResolvedValue(auditor);
  api.deleteRole.mockReset().mockResolvedValue(undefined);
  api.listMenus.mockReset().mockResolvedValue([]);
  api.deleteMenu.mockReset().mockResolvedValue(undefined);
  useSession.setState({ token: "t", user: sessionUserFor("super_admin") });
});

async function show(roles = [superAdmin, techLead, auditor]) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PermissionMatrix roles={roles} />
    </QueryClientProvider>,
  );
  const person = userEvent.setup();
  await screen.findByRole("button", { name: /^Catalog/ });
  return person;
}
const menu = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const box = (name: string) => screen.getByRole("checkbox", { name });

describe("PermissionMatrix", () => {
  it("role jadi kolom, dan menu yang tertutup menunjukkan huruf hak tiap role", async () => {
    await show();
    for (const name of [/Superadmin/, /Tech Lead/, /Auditor/]) {
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    const cells = within(menu("Catalog").closest("tr")!).getAllByRole("cell");
    expect(cells.map((c) => c.textContent)).toEqual(["", "RCD", "R"]);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("membuka menu menampilkan aksi yang ada, route-nya, dan centang per role", async () => {
    const person = await show();
    await person.click(menu("Catalog"));
    expect(box("Catalog create for Tech Lead")).toBeChecked();
    expect(box("Catalog create for Auditor")).not.toBeChecked();
    expect(screen.getAllByText("/catalog-vulnas")).toHaveLength(2);
    expect(screen.queryByRole("checkbox", { name: /Catalog print/ })).not.toBeInTheDocument();
  });

  it("menu admin hanya untuk Super Admin, menu kerja tidak untuk Super Admin, hak penjaga aksesnya terkunci", async () => {
    const person = await show();
    await person.click(menu("Users"));
    await person.click(menu("Catalog"));
    expect(box("Users read for Tech Lead")).toBeDisabled();
    expect(box("Users read for Tech Lead")).not.toBeChecked();
    expect(box("Users read for Superadmin")).toBeChecked();
    expect(box("Users read for Superadmin")).toBeDisabled();
    expect(box("Users create for Superadmin")).toBeEnabled();
    expect(box("Catalog read for Superadmin")).toBeDisabled();
  });

  it("mengubah centang memunculkan bar perubahan, Discard mengembalikannya", async () => {
    const person = await show();
    await person.click(menu("Catalog"));
    await person.click(box("Catalog create for Auditor"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    await person.click(box("Catalog delete for Tech Lead"));
    expect(screen.getByText("2 unsaved changes")).toBeInTheDocument();
    await person.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
    expect(box("Catalog create for Auditor")).not.toBeChecked();
  });

  it("Save changes mengirim tiap role yang berubah, hanya menu yang berubah", async () => {
    const person = await show();
    await person.click(menu("Catalog"));
    await person.click(box("Catalog create for Auditor"));
    await person.click(box("Catalog delete for Tech Lead"));
    await person.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.setRolePermissions).toHaveBeenCalledTimes(2));
    const none = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };
    expect(api.setRolePermissions).toHaveBeenCalledWith(7, [{ menu_key: "catalog", ...none, can_read: true, can_create: true }]);
    expect(api.setRolePermissions).toHaveBeenCalledWith(2, [{ menu_key: "catalog", ...none, can_read: true, can_create: true }]);
    await waitFor(() => expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument());
  });

  it("gagal menyimpan: alasan dari server tampil dan perubahannya tetap ada", async () => {
    api.setRolePermissions.mockRejectedValue(new ApiError("Unknown menu: x", 400));
    const person = await show();
    await person.click(menu("Catalog"));
    await person.click(box("Catalog create for Auditor"));
    await person.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Unknown menu: x")).toBeInTheDocument();
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
  });

  it("pencarian route hanya menampilkan menu yang cocok, langsung terbuka", async () => {
    const person = await show();
    await person.type(screen.getByRole("searchbox", { name: "Search menu or route" }), "catalog-vulnas");
    expect(box("Catalog read for Tech Lead")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Projects/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Users/ })).not.toBeInTheDocument();
  });
});

describe("PermissionMatrix: detail role lewat tombol di kolomnya", () => {
  it("role buatan: ganti cakupan proyek dan hapus lewat konfirmasi", async () => {
    const person = await show();
    await person.click(screen.getByRole("button", { name: "Auditor details" }));
    const dialog = await screen.findByRole("dialog", { name: "Auditor" });
    await person.selectOptions(within(dialog).getByRole("combobox", { name: "Projects reached" }), "assigned");
    await waitFor(() => expect(api.updateRole).toHaveBeenCalledWith(7, { data_scope: "assigned" }));
    await person.click(within(dialog).getByRole("button", { name: "Delete role" }));
    await person.click(within(dialog).getByRole("button", { name: "Yes, delete role" }));
    await waitFor(() => expect(api.deleteRole).toHaveBeenCalledWith(7));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("role buatan bisa diubah namanya", async () => {
    const person = await show();
    await person.click(screen.getByRole("button", { name: "Auditor details" }));
    await person.click(await screen.findByRole("button", { name: "Edit details" }));
    expect(await screen.findByRole("dialog", { name: "Edit role" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Auditor");
  });

  it("tanpa hak hapus role tidak ada tombol Delete role", async () => {
    useSession.setState({ user: withoutRights(sessionUserFor("super_admin"), "roles", "can_delete") });
    const person = await show();
    await person.click(screen.getByRole("button", { name: "Auditor details" }));
    const dialog = await screen.findByRole("dialog", { name: "Auditor" });
    expect(within(dialog).queryByRole("button", { name: "Delete role" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Edit details" })).toBeInTheDocument();
  });

  it("role bawaan hanya bisa dilihat", async () => {
    const person = await show();
    await person.click(screen.getByRole("button", { name: "Tech Lead details" }));
    const dialog = await screen.findByRole("dialog", { name: "Tech Lead" });
    expect(within(dialog).getByText("Built-in")).toBeInTheDocument();
    expect(within(dialog).getByText("All projects")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Delete role" })).not.toBeInTheDocument();
  });

  it("role buatan yang masih dipakai tidak bisa dihapus", async () => {
    const person = await show([superAdmin, { ...auditor, user_count: 2 }]);
    await person.click(screen.getByRole("button", { name: "Auditor details" }));
    const dialog = await screen.findByRole("dialog", { name: "Auditor" });
    expect(within(dialog).getByRole("button", { name: "Delete role" })).toBeDisabled();
    expect(within(dialog).getByText("2 users still have this role.")).toBeInTheDocument();
  });
});

describe("PermissionMatrix: menu tambahan", () => {
  const exportRoute = { method: "GET", path: "/audit-logs/export", menu_key: "custom_audit_log", action: "print" };
  const audit = { menu_key: "custom_audit_log", menu_name: "Audit Log", menu_url: "/audit-log", built_in: false, routes: [exportRoute] };
  const give = (techLeadLetters = "") =>
    api.getRolePermissions.mockImplementation(async (id: number) => [
      ...permissions[id]!,
      rights("custom_audit_log", "Audit Log", id === 2 ? techLeadLetters : ""),
    ]);

  beforeEach(() => {
    give();
    api.listMenus.mockResolvedValue([audit]);
    api.listPermissionRoutes.mockResolvedValue([...routes, exportRoute]);
  });

  const ready = async () => {
    const person = await show();
    await screen.findByText("Added menus");
    return person;
  };

  it("punya kelompok sendiri, dengan aksi yang route-nya ada ditambah read untuk halamannya", async () => {
    const person = await ready();
    await person.click(menu("Audit Log"));
    expect(box("Audit Log read for Tech Lead")).toBeEnabled();
    expect(box("Audit Log print for Tech Lead")).toBeEnabled();
    expect(box("Audit Log print for Superadmin")).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: /Audit Log create/ })).not.toBeInTheDocument();
  });

  it("tanpa halaman, read tidak ditawarkan karena tidak berpengaruh", async () => {
    api.listMenus.mockResolvedValue([{ ...audit, menu_url: "" }]);
    const person = await ready();
    await person.click(menu("Audit Log"));
    expect(box("Audit Log print for Tech Lead")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Audit Log read/ })).not.toBeInTheDocument();
  });

  it("bertanda New selama belum ada role yang diberi hak", async () => {
    await ready();
    expect(screen.getByText("New")).toBeInTheDocument();
  });

  it("tanda New hilang sesudah ada role yang diberi hak", async () => {
    give("P");
    await ready();
    expect(screen.queryByText("New")).not.toBeInTheDocument();
  });

  it("Delete minta konfirmasi dulu, lalu menghapus di server dan membuang centang yang belum disimpan", async () => {
    const person = await ready();
    await person.click(menu("Audit Log"));
    await person.click(box("Audit Log print for Tech Lead"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();

    await person.click(screen.getByRole("button", { name: "Delete menu Audit Log" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Audit Log?" });
    expect(api.deleteMenu).not.toHaveBeenCalled();
    await person.click(within(dialog).getByRole("button", { name: "Yes, delete menu" }));

    await waitFor(() => expect(api.deleteMenu).toHaveBeenCalledWith("custom_audit_log"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
  });

  it("hanya menu tambahan yang punya Delete, dan hanya dengan hak hapus", async () => {
    await ready();
    expect(screen.getByRole("button", { name: "Delete menu Audit Log" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete menu Catalog" })).not.toBeInTheDocument();
  });

  it("tanpa hak hapus tidak ada tombol Delete menu", async () => {
    useSession.setState({ user: withoutRights(sessionUserFor("super_admin"), "roles", "can_delete") });
    await ready();
    expect(screen.queryByRole("button", { name: /Delete menu/ })).not.toBeInTheDocument();
  });
});
