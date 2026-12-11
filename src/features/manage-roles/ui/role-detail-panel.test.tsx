import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleDetail } from "@/entities/user";
import { ApiError } from "@/shared/api";
import { RoleDetailPanel } from "./role-detail-panel";

const api = vi.hoisted(() => ({
  getRolePermissions: vi.fn(),
  setRolePermissions: vi.fn(),
  updateRole: vi.fn(),
  deleteRole: vi.fn(),
}));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const none = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };
const rows = [
  { menu_key: "dashboard", menu_name: "Dashboard", ...none, can_read: true },
  { menu_key: "projects", menu_name: "Projects", ...none, can_read: true },
  { menu_key: "catalog", menu_name: "Catalog", ...none, can_read: true, can_create: true },
  { menu_key: "users", menu_name: "Users", ...none, can_read: true },
  { menu_key: "roles", menu_name: "Role Permissions", ...none, can_read: true, can_update: true },
];

const custom: RoleDetail = { role_id: 7, role_name: "Auditor", description: "Reads projects", data_scope: "all", is_system: false, user_count: 0 };
const pentester: RoleDetail = { role_id: 4, role_name: "pentester", description: "Tests assets", data_scope: "assigned", is_system: true, user_count: 3 };
const superAdmin: RoleDetail = { role_id: 1, role_name: "super_admin", description: "", data_scope: "all", is_system: true, user_count: 1 };

beforeEach(() => {
  api.getRolePermissions.mockReset().mockResolvedValue(rows);
  api.setRolePermissions.mockReset().mockResolvedValue(rows);
  api.updateRole.mockReset().mockResolvedValue(custom);
  api.deleteRole.mockReset().mockResolvedValue(undefined);
});

function show(role: RoleDetail, onDeleted = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RoleDetailPanel role={role} onDeleted={onDeleted} />
    </QueryClientProvider>,
  );
  return onDeleted;
}

describe("RoleDetailPanel: matriks hak", () => {
  it("menampilkan hak role di tiap menu sebagai centang", async () => {
    show(custom);
    expect(await screen.findByRole("checkbox", { name: "Catalog create" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Catalog read" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Catalog delete" })).not.toBeChecked();
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
  });

  it("mengubah centang memunculkan bar perubahan; Discard mengembalikannya", async () => {
    const person = userEvent.setup();
    show(custom);
    await person.click(await screen.findByRole("checkbox", { name: "Projects delete" }));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    await person.click(screen.getByRole("checkbox", { name: "Projects update" }));
    expect(screen.getByText("2 unsaved changes")).toBeInTheDocument();

    await person.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Projects delete" })).not.toBeChecked();
  });

  it("mencentang lalu mencabut lagi tidak dihitung sebagai perubahan", async () => {
    const person = userEvent.setup();
    show(custom);
    const box = await screen.findByRole("checkbox", { name: "Projects delete" });
    await person.click(box);
    await person.click(box);
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
  });

  it("Save changes hanya mengirim menu yang berubah, dengan keenam haknya", async () => {
    const person = userEvent.setup();
    show(custom);
    await person.click(await screen.findByRole("checkbox", { name: "Projects delete" }));
    await person.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.setRolePermissions).toHaveBeenCalledTimes(1));
    expect(api.setRolePermissions).toHaveBeenCalledWith(7, [
      { menu_key: "projects", can_read: true, can_create: false, can_update: false, can_delete: true, can_approve: false, can_print: false },
    ]);
    await waitFor(() => expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument());
  });

  it("menampilkan alasan dari server dan menyimpan centangnya", async () => {
    api.setRolePermissions.mockRejectedValue(new ApiError("Unknown menu: x", 400));
    const person = userEvent.setup();
    show(custom);
    await person.click(await screen.findByRole("checkbox", { name: "Projects delete" }));
    await person.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Unknown menu: x")).toBeInTheDocument();
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
  });

  it("Super Admin: hak Users dan Role Permissions yang menjaga aksesnya terkunci", async () => {
    show(superAdmin);
    for (const name of ["Users read", "Role Permissions read", "Role Permissions update"]) {
      expect(await screen.findByRole("checkbox", { name })).toBeDisabled();
    }
    expect(screen.getByRole("checkbox", { name: "Role Permissions create" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Users delete" })).toBeEnabled();
  });
});

describe("RoleDetailPanel: menu yang bisa diatur per role", () => {
  it("role selain Super Admin tidak punya bagian Administration: Users dan Role Permissions tidak bisa diberikan", async () => {
    show(custom);
    await screen.findByRole("checkbox", { name: "Catalog read" });
    expect(screen.queryByText("Administration")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Users read" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Role Permissions read" })).not.toBeInTheDocument();
  });

  it("Super Admin hanya punya Dashboard, Users, dan Role Permissions: menu kerja tidak ditampilkan", async () => {
    show(superAdmin);
    await screen.findByRole("checkbox", { name: "Users read" });
    expect(screen.getByRole("checkbox", { name: "Dashboard read" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Role Permissions read" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Projects read" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Catalog read" })).not.toBeInTheDocument();
    expect(screen.queryByText("Library")).not.toBeInTheDocument();
  });
});

describe("RoleDetailPanel: aksi yang tidak ada di sebuah menu", () => {
  it("kotaknya diblokir: Dashboard cuma bisa Read", async () => {
    show(custom);
    expect(await screen.findByRole("checkbox", { name: "Dashboard read" })).toBeEnabled();
    for (const action of ["create", "update", "delete", "approve", "print"]) {
      expect(screen.getByRole("checkbox", { name: `Dashboard ${action}` })).toBeDisabled();
    }
    expect(screen.getByRole("checkbox", { name: "Projects approve" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Projects print" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Catalog print" })).toBeDisabled();
  });

  it("kotak yang diblokir tampil kosong walaupun datanya tercentang, dan tidak bisa diubah", async () => {
    api.getRolePermissions.mockResolvedValue([{ menu_key: "dashboard", menu_name: "Dashboard", ...none, can_read: true, can_create: true }]);
    const person = userEvent.setup();
    show(custom);
    const box = await screen.findByRole("checkbox", { name: "Dashboard create" });
    expect(box).not.toBeChecked();
    await person.click(box);
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
  });

  it("berlaku juga untuk Super Admin", async () => {
    show(superAdmin);
    expect(await screen.findByRole("checkbox", { name: "Users approve" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Role Permissions print" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Dashboard create" })).toBeDisabled();
  });
});

describe("RoleDetailPanel: kepala role", () => {
  it("role bawaan: tanda Built-in, cakupan hanya teks, tanpa tombol hapus", async () => {
    show(pentester);
    await screen.findByRole("checkbox", { name: "Catalog read" });
    expect(screen.getByText("Built-in")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Projects reached" })).not.toBeInTheDocument();
    expect(screen.getByText("Projects they are assigned to")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete role" })).not.toBeInTheDocument();
  });

  it("role buatan: cakupan bisa diganti dan langsung disimpan", async () => {
    const person = userEvent.setup();
    show(custom);
    expect(screen.getByText("Custom")).toBeInTheDocument();
    await person.selectOptions(await screen.findByRole("combobox", { name: "Projects reached" }), "assigned");
    await waitFor(() => expect(api.updateRole).toHaveBeenCalledWith(7, { data_scope: "assigned" }));
  });

  it("role buatan yang masih dipakai tidak bisa dihapus", async () => {
    show({ ...custom, user_count: 2 });
    expect(await screen.findByRole("button", { name: "Delete role" })).toBeDisabled();
    expect(screen.getByText("2 users still have this role.")).toBeInTheDocument();
  });

  it("menghapus role buatan lewat konfirmasi", async () => {
    const person = userEvent.setup();
    const onDeleted = show(custom);
    await person.click(await screen.findByRole("button", { name: "Delete role" }));
    const confirm = await screen.findByRole("dialog");
    expect(within(confirm).getByText(/cannot be undone/i)).toBeInTheDocument();
    await person.click(within(confirm).getByRole("button", { name: "Yes, delete role" }));
    await waitFor(() => expect(api.deleteRole).toHaveBeenCalledWith(7));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });
});
