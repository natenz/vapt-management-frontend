import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/entities/user";
import { ApiError } from "@/shared/api";
import { UserRolesDialog } from "./user-roles-dialog";

const api = vi.hoisted(() => ({ listRoles: vi.fn(), getRolePermissions: vi.fn(), setUserRoles: vi.fn() }));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const roles = [
  { role_id: 3, role_name: "project_manager" },
  { role_id: 4, role_name: "pentester" },
  { role_id: 5, role_name: "technical_writer" },
];
const dimas = {
  sys_user_id: 9, username: "dimas", email: "dimas@vapt.local", role_id: 4, default_role_id: 4,
  role: roles[1], roles: [roles[1]], profile: { user_id: 9, full_name: "Dimas Saputra" },
} as User;

const none = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };
const permissions: Record<number, unknown[]> = {
  4: [
    { menu_key: "findings", menu_name: "Findings", ...none, can_read: true, can_create: true },
    { menu_key: "users", menu_name: "Users", ...none },
  ],
  5: [{ menu_key: "report", menu_name: "Report", ...none, can_read: true, can_print: true }],
};

beforeEach(() => {
  api.listRoles.mockReset().mockResolvedValue(roles);
  api.getRolePermissions.mockReset().mockImplementation(async (id: number) => permissions[id] ?? []);
  api.setUserRoles.mockReset().mockResolvedValue(dimas);
});

function open() {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <UserRolesDialog user={dimas} onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

describe("UserRolesDialog", () => {
  it("menampilkan role orangnya dan apa yang bisa dilakukan sebagai role itu", async () => {
    open();
    const panel = screen.getByRole("dialog", { name: "Dimas Saputra" });
    // Popup di tengah layar, bukan panel geser dari samping.
    expect(panel).toHaveAttribute("data-slot", "dialog-content");
    expect(await within(panel).findByRole("checkbox", { name: "Pentester" })).toBeChecked();
    expect(within(panel).getByRole("checkbox", { name: "Tech Writer" })).not.toBeChecked();
    expect(within(panel).getByText("Default")).toBeInTheDocument();
    expect(await within(panel).findByText("Read, create")).toBeInTheDocument();
    // Menu tanpa hak apa pun tidak ditampilkan.
    expect(within(panel).queryByText("Users")).not.toBeInTheDocument();
  });

  it("menambah role, memindahkan default, dan menyimpan", async () => {
    const person = userEvent.setup();
    const onClose = open();
    await person.click(await screen.findByRole("checkbox", { name: "Tech Writer" }));
    await person.click(screen.getByRole("button", { name: "Set Tech Writer as default" }));
    await person.click(screen.getByRole("button", { name: "Can do as Tech Writer" }));
    expect(await screen.findByText("Read, print")).toBeInTheDocument();

    await person.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.setUserRoles).toHaveBeenCalledWith(9, { role_ids: [4, 5], default_role_id: 5 });
  });

  it("melepas role default memindahkan default ke role yang tersisa; role terakhir tidak bisa dilepas", async () => {
    const person = userEvent.setup();
    open();
    const pentester = await screen.findByRole("checkbox", { name: "Pentester" });
    expect(pentester).toBeDisabled();
    await person.click(screen.getByRole("checkbox", { name: "Tech Writer" }));
    await person.click(pentester);
    await person.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.setUserRoles).toHaveBeenCalledWith(9, { role_ids: [5], default_role_id: 5 }));
  });

  it("Cancel menutup tanpa menyimpan", async () => {
    const person = userEvent.setup();
    const onClose = open();
    await person.click(await screen.findByRole("checkbox", { name: "Tech Writer" }));
    await person.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(api.setUserRoles).not.toHaveBeenCalled();
  });

  it("menampilkan alasan dari server dan tetap terbuka", async () => {
    api.setUserRoles.mockRejectedValue(new ApiError("At least one Super Admin is required.", 409));
    const person = userEvent.setup();
    const onClose = open();
    await screen.findByRole("checkbox", { name: "Pentester" });
    await person.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("At least one Super Admin is required.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
