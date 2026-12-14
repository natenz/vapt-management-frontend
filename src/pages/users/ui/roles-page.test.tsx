import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleDetail } from "@/entities/user";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { RolesPage } from "./roles-page";

const api = vi.hoisted(() => ({
  listRoles: vi.fn(),
  getRolePermissions: vi.fn(),
  listPermissionRoutes: vi.fn(),
  createRole: vi.fn(),
  listMenus: vi.fn(),
  listServerRoutes: vi.fn(),
}));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const roles: RoleDetail[] = [
  { role_id: 1, role_name: "super_admin", data_scope: "all", is_system: true, user_count: 1 },
  { role_id: 4, role_name: "pentester", data_scope: "assigned", is_system: true, user_count: 3 },
];
const none = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };

beforeEach(() => {
  api.listRoles.mockReset().mockResolvedValue(roles);
  api.getRolePermissions.mockReset().mockResolvedValue([{ menu_key: "catalog", menu_name: "Catalog", ...none, can_read: true }]);
  api.listPermissionRoutes.mockReset().mockResolvedValue([]);
  api.createRole.mockReset();
  api.listMenus.mockReset().mockResolvedValue([]);
  api.listServerRoutes.mockReset().mockResolvedValue([]);
  useSession.setState({ token: "t", user: sessionUserFor("super_admin") });
});

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RolesPage />
    </QueryClientProvider>,
  );
}

describe("RolesPage", () => {
  it("menampilkan semua role sebagai kolom satu tabel", async () => {
    show();
    expect(await screen.findByRole("columnheader", { name: /Superadmin/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Pentester/ })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Catalog/ })).toBeInTheDocument();
  });

  it("New role membuat role, lalu muncul sebagai kolom baru", async () => {
    const person = userEvent.setup();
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
    expect(await screen.findByRole("columnheader", { name: /Trainee/ })).toBeInTheDocument();
  });

  it("Add menu membuka dialog yang mengecek route di server", async () => {
    const person = userEvent.setup();
    show();
    await person.click(await screen.findByRole("button", { name: "Add menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Add menu" });
    expect(await within(dialog).findByText("The server has no new feature yet")).toBeInTheDocument();
    expect(api.listServerRoutes).toHaveBeenCalled();
  });

  it("tanpa hak membuat tidak ada tombol Add menu", async () => {
    useSession.setState({ user: withoutRights(sessionUserFor("super_admin"), "roles", "can_create") });
    show();
    await screen.findByRole("columnheader", { name: /Pentester/ });
    expect(screen.queryByRole("button", { name: "Add menu" })).not.toBeInTheDocument();
  });

  it("tanpa hak membuat role tidak ada tombol New role", async () => {
    useSession.setState({ user: withoutRights(sessionUserFor("super_admin"), "roles", "can_create") });
    show();
    await screen.findByRole("columnheader", { name: /Pentester/ });
    expect(screen.queryByRole("button", { name: "New role" })).not.toBeInTheDocument();
  });

  it("menampilkan pesan kalau daftar role gagal dimuat", async () => {
    api.listRoles.mockRejectedValue(new Error("boom"));
    show();
    expect(await screen.findByText("boom")).toBeInTheDocument();
  });
});
