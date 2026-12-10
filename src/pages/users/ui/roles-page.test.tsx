import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleDetail } from "@/entities/user";
import { RolesPage } from "./roles-page";

const api = vi.hoisted(() => ({
  listRoles: vi.fn(),
  getRolePermissions: vi.fn(),
  createRole: vi.fn(),
  setRolePermissions: vi.fn(),
  updateRole: vi.fn(),
  deleteRole: vi.fn(),
}));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const roles: RoleDetail[] = [
  { role_id: 1, role_name: "super_admin", description: "Manage users", data_scope: "all", is_system: true, user_count: 1 },
  { role_id: 4, role_name: "pentester", description: "Tests assets", data_scope: "assigned", is_system: true, user_count: 3 },
  { role_id: 7, role_name: "Auditor", description: "Reads projects", data_scope: "all", is_system: false, user_count: 0 },
];
const none = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };

beforeEach(() => {
  api.listRoles.mockReset().mockResolvedValue(roles);
  api.getRolePermissions.mockReset().mockResolvedValue([{ menu_key: "catalog", menu_name: "Catalog", ...none, can_read: true }]);
  api.createRole.mockReset().mockResolvedValue({ role_id: 8, role_name: "Trainee", data_scope: "assigned", is_system: false, user_count: 0 });
  api.deleteRole.mockReset().mockResolvedValue(undefined);
});

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RolesPage />
    </QueryClientProvider>,
  );
}

describe("RolesPage", () => {
  it("menampilkan daftar role dengan jumlah user dan membuka role pertama", async () => {
    show();
    const list = await screen.findByRole("list", { name: "Roles" });
    expect(within(list).getByRole("button", { name: /Pentester/ })).toHaveTextContent("3 users");
    expect(within(list).getByRole("button", { name: /Superadmin/ })).toHaveTextContent("1 user");
    expect(within(list).getByRole("button", { name: /Auditor/ })).toHaveTextContent("0 users");
    expect(await screen.findByRole("heading", { name: "Superadmin" })).toBeInTheDocument();
  });

  it("memilih role menampilkan detailnya", async () => {
    const person = userEvent.setup();
    show();
    await person.click(await screen.findByRole("button", { name: /Auditor/ }));
    expect(await screen.findByRole("heading", { name: "Auditor" })).toBeInTheDocument();
    expect(screen.getByText("Custom")).toBeInTheDocument();
    await waitFor(() => expect(api.getRolePermissions).toHaveBeenCalledWith(7));
  });

  it("New role membuat role lalu langsung membukanya", async () => {
    const person = userEvent.setup();
    // Sesudah dibuat, daftar dari server sudah memuat role barunya.
    const created = { role_id: 8, role_name: "Trainee", data_scope: "assigned", is_system: false, user_count: 0 };
    api.createRole.mockImplementation(async () => {
      api.listRoles.mockResolvedValue([...roles, created]);
      return created;
    });
    show();
    await person.click(await screen.findByRole("button", { name: "New role" }));
    await person.type(screen.getByLabelText("Name"), "Trainee");
    await person.click(screen.getByRole("button", { name: "Create role" }));
    await waitFor(() => expect(api.createRole).toHaveBeenCalled());
    expect(await screen.findByRole("heading", { name: "Trainee" })).toBeInTheDocument();
  });

  it("sesudah role dihapus, kembali ke role pertama", async () => {
    const person = userEvent.setup();
    show();
    await person.click(await screen.findByRole("button", { name: /Auditor/ }));
    await person.click(await screen.findByRole("button", { name: "Delete role" }));
    await person.click(await screen.findByRole("button", { name: "Yes, delete role" }));
    await waitFor(() => expect(api.deleteRole).toHaveBeenCalledWith(7));
    expect(await screen.findByRole("heading", { name: "Superadmin" })).toBeInTheDocument();
  });

  it("menampilkan pesan kalau daftar role gagal dimuat", async () => {
    api.listRoles.mockRejectedValue(new Error("boom"));
    show();
    expect(await screen.findByText("boom")).toBeInTheDocument();
  });
});
