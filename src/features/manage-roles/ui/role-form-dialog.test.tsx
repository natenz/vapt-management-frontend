import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleDetail } from "@/entities/user";
import { ApiError } from "@/shared/api";
import { RoleFormDialog } from "./role-form-dialog";

const api = vi.hoisted(() => ({ createRole: vi.fn(), updateRole: vi.fn() }));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const roles: RoleDetail[] = [
  { role_id: 4, role_name: "pentester", is_system: true, data_scope: "assigned" },
  { role_id: 5, role_name: "technical_writer", is_system: true, data_scope: "assigned" },
];
const saved: RoleDetail = { role_id: 9, role_name: "Auditor", data_scope: "all", is_system: false };

beforeEach(() => {
  api.createRole.mockReset().mockResolvedValue(saved);
  api.updateRole.mockReset().mockResolvedValue(saved);
});

function open(props: Partial<React.ComponentProps<typeof RoleFormDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RoleFormDialog open onOpenChange={onOpenChange} onSaved={onSaved} roles={roles} {...props} />
    </QueryClientProvider>,
  );
  return { onOpenChange, onSaved };
}

describe("RoleFormDialog: role baru", () => {
  it("nama wajib diisi", async () => {
    const person = userEvent.setup();
    open();
    await person.click(screen.getByRole("button", { name: "Create role" }));
    expect(await screen.findByText("Enter a role name")).toBeInTheDocument();
    expect(api.createRole).not.toHaveBeenCalled();
  });

  it("membuat role kosong dengan cakupan yang dipilih", async () => {
    const person = userEvent.setup();
    const { onSaved, onOpenChange } = open();
    await person.type(screen.getByLabelText("Name"), "  Auditor ");
    await person.type(screen.getByLabelText("Description"), "Reads projects");
    await person.selectOptions(screen.getByLabelText("Projects reached"), "all");
    await person.click(screen.getByRole("button", { name: "Create role" }));

    await waitFor(() =>
      expect(api.createRole).toHaveBeenCalledWith({ role_name: "Auditor", description: "Reads projects", data_scope: "all" }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("bisa mulai dari hak role lain", async () => {
    const person = userEvent.setup();
    open();
    await person.type(screen.getByLabelText("Name"), "Trainee");
    await person.selectOptions(screen.getByLabelText("Start from the rights of"), "4");
    await person.click(screen.getByRole("button", { name: "Create role" }));
    await waitFor(() =>
      expect(api.createRole).toHaveBeenCalledWith({ role_name: "Trainee", description: "", data_scope: "assigned", copy_from_role_id: 4 }),
    );
  });

  it("menampilkan alasan dari server dan tetap terbuka", async () => {
    api.createRole.mockRejectedValue(new ApiError("A role with that name already exists.", 409));
    const person = userEvent.setup();
    const { onOpenChange } = open();
    await person.type(screen.getByLabelText("Name"), "Pentester");
    await person.click(screen.getByRole("button", { name: "Create role" }));
    expect(await screen.findByText("A role with that name already exists.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe("RoleFormDialog: ubah role", () => {
  it("memuat nama dan deskripsi, lalu menyimpannya", async () => {
    const person = userEvent.setup();
    const { onSaved } = open({ role: { ...saved, description: "Old text" } });
    expect(screen.getByLabelText("Name")).toHaveValue("Auditor");
    expect(screen.queryByLabelText("Start from the rights of")).not.toBeInTheDocument();
    const description = screen.getByLabelText("Description");
    await person.clear(description);
    await person.type(description, "New text");
    await person.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateRole).toHaveBeenCalledWith(9, { role_name: "Auditor", description: "New text" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
