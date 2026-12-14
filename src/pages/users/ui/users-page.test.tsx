import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import type { RoleDetail, User } from "@/entities/user";
import { sessionUserFor } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { UsersPage } from "./users-page";
import { pickRowAction } from "@/shared/testing/row-actions";

const mockUsers: User[] = [
  {
    sys_user_id: 1,
    username: "superadmin",
    email: "superadmin@vapt.local",
    role_id: 1,
    role: { role_id: 1, role_name: "super_admin" },
    profile: { user_id: 1, full_name: "Super Admin", department: "IT Security", phone_number: "0811111111" },
  },
  {
    sys_user_id: 4,
    username: "pentester.budi",
    email: "budi@vapt.local",
    role_id: 4,
    role: { role_id: 4, role_name: "pentester" },
    roles: [
      { role_id: 4, role_name: "pentester" },
      { role_id: 5, role_name: "technical_writer" },
    ],
    default_role_id: 4,
    profile: { user_id: 4, full_name: "Budi Santoso", department: "Offensive Security", phone_number: "081234567890" },
  },
];

const mockRoles: RoleDetail[] = [
  { role_id: 1, role_name: "super_admin", description: "Super Admin" },
  { role_id: 4, role_name: "pentester", description: "Pentester" },
  { role_id: 5, role_name: "technical_writer", description: "Writer" },
];

const mockCreateUser = vi.fn();
const mockUpdateUser = vi.fn();
const mockDeleteUser = vi.fn();

vi.mock("@/entities/user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/user")>();
  return {
    ...actual,
    listUsers: async () => mockUsers,
    listRoles: async () => mockRoles,
    getRolePermissions: async () => [],
    createUser: (...args: unknown[]) => mockCreateUser(...args),
    updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    deleteUser: (...args: unknown[]) => mockDeleteUser(...args),
  };
});

beforeAll(() => {
  // Centang Radix di dalam <form> memakai ResizeObserver; jsdom belum punya.
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

describe("UsersPage", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    useSession.getState().setSession({
      access_token: "token",
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      user: { ...sessionUserFor("super_admin"), username: "superadmin", profile: { user_id: 1, full_name: "Super Admin" } },
    });
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <UsersPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("tombol Add, Edit, Delete, dan panel role mengikuti hak di menu Users", async () => {
    useSession.setState({ user: withoutRights(useSession.getState().user!, "users", "can_create", "can_update", "can_delete") });
    const user = userEvent.setup();
    renderComponent();
    await user.click(await screen.findByText("Budi Santoso"));
    expect(screen.queryByRole("button", { name: /add user/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Actions for / })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("merender daftar pengguna beserta role dan aksinya", async () => {
    renderComponent();
    expect(await screen.findByText("Super Admin")).toBeInTheDocument();
    expect(screen.getByText("Budi Santoso")).toBeInTheDocument();
    expect(screen.getByText("@superadmin")).toBeInTheDocument();
    expect(screen.getByText("@pentester.budi")).toBeInTheDocument();
    expect(screen.getByText("superadmin@vapt.local")).toBeInTheDocument();
    expect(screen.getByText("budi@vapt.local")).toBeInTheDocument();
  });

  it("membuka modal tambah pengguna dan berhasil submit data baru", async () => {
    const user = userEvent.setup();
    mockCreateUser.mockResolvedValueOnce({
      sys_user_id: 9,
      username: "new.pentester",
      email: "new.pentester@vapt.local",
      role_id: 4,
      role: { role_id: 4, role_name: "pentester" },
      profile: { user_id: 9, full_name: "New Pentester" },
    });

    renderComponent();
    await screen.findByText("Super Admin");

    // Klik tombol Tambah User
    const addButton = screen.getByRole("button", { name: /add user/i });
    await user.click(addButton);

    expect(screen.getByRole("heading", { name: /add new user/i })).toBeInTheDocument();

    // Isi field form
    const nameInput = screen.getByPlaceholderText("New Pentester");
    const usernameInput = screen.getByPlaceholderText("new.pentester");
    const emailInput = screen.getByPlaceholderText("new.pentester@vapt.local");
    const passwordInput = screen.getByPlaceholderText("At least 8 characters");

    await user.type(nameInput, "New Pentester");
    await user.type(usernameInput, "new.pentester");
    await user.type(emailInput, "new.pentester@vapt.local");
    await user.type(passwordInput, "Password123!");

    // Submit form
    const submitBtn = screen.getByRole("button", { name: /save user/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(mockCreateUser).toHaveBeenCalledWith({
        full_name: "New Pentester",
        username: "new.pentester",
        email: "new.pentester@vapt.local",
        password: "Password123!",
        role_id: 4,
        phone_number: undefined,
        department: undefined,
      });
    });
  });

  it("tambah pengguna dengan beberapa role: role_ids dikirim bersama role default", async () => {
    const user = userEvent.setup();
    mockCreateUser.mockResolvedValueOnce({ ...mockUsers[1], sys_user_id: 10, username: "dimas" });

    renderComponent();
    await screen.findByText("Super Admin");
    await user.click(screen.getByRole("button", { name: /add user/i }));
    const dialog = await screen.findByRole("dialog", { name: /add new user/i });

    await user.type(within(dialog).getByPlaceholderText("New Pentester"), "Dimas");
    await user.type(within(dialog).getByPlaceholderText("new.pentester"), "dimas");
    await user.type(within(dialog).getByPlaceholderText("new.pentester@vapt.local"), "dimas@vapt.local");
    await user.type(within(dialog).getByPlaceholderText("At least 8 characters"), "Password123!");

    // Pentester sudah tercentang sebagai default; tambah Tech Writer dan jadikan default.
    expect(await within(dialog).findByRole("checkbox", { name: "Pentester" })).toBeChecked();
    await user.click(within(dialog).getByRole("checkbox", { name: "Tech Writer" }));
    await user.click(within(dialog).getByRole("button", { name: "Set Tech Writer as default" }));
    await user.click(within(dialog).getByRole("button", { name: /save user/i }));

    await waitFor(() =>
      expect(mockCreateUser).toHaveBeenCalledWith(expect.objectContaining({ username: "dimas", role_id: 5, role_ids: [4, 5] })),
    );
  });

  it("menampilkan semua role seseorang di barisnya", async () => {
    renderComponent();
    const row = (await screen.findByText("Budi Santoso")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Pentester")).toBeInTheDocument();
    expect(within(row).getByText("Tech Writer")).toBeInTheDocument();
  });

  it("klik baris membuka panel role orang itu", async () => {
    const user = userEvent.setup();
    renderComponent();
    await user.click(await screen.findByText("Budi Santoso"));
    expect(await screen.findByRole("dialog", { name: "Budi Santoso" })).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: "Pentester" })).toBeChecked();
  });

  it("form edit hanya mengubah data diri, bukan role", async () => {
    const user = userEvent.setup();
    mockUpdateUser.mockResolvedValueOnce(mockUsers[1]);
    renderComponent();
    await screen.findByText("Budi Santoso");
    await pickRowAction("pentester.budi", "Edit");
    const dialog = screen.getByRole("dialog", { name: /edit user/i });
    expect(within(dialog).queryByLabelText("User Role")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(mockUpdateUser).toHaveBeenCalled());
    expect(mockUpdateUser.mock.calls[0]![1]).not.toHaveProperty("role_id");
  });

  it("menonaktifkan tombol hapus untuk akun diri sendiri", async () => {
    const user = userEvent.setup();
    renderComponent();
    await screen.findByText("Super Admin");

    await user.click(screen.getByRole("button", { name: "Actions for superadmin" }));
    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Actions for pentester.budi" }));
    expect(screen.getByRole("menuitem", { name: "Delete" })).not.toHaveAttribute("aria-disabled");
  });

  it("membuka konfirmasi hapus dan memanggil deleteUser saat dikonfirmasi", async () => {
    const user = userEvent.setup();
    mockDeleteUser.mockResolvedValueOnce({});

    renderComponent();
    await screen.findByText("Budi Santoso");

    await pickRowAction("pentester.budi", "Delete");

    expect(screen.getByRole("heading", { name: /delete user/i })).toBeInTheDocument();
    expect(screen.getByText(/are you sure you want to delete the account/i)).toBeInTheDocument();

    const confirmBtn = screen.getByRole("button", { name: /yes, delete user/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(mockDeleteUser).toHaveBeenCalledWith(4);
    });
  });

  it("membuka modal edit dan memanggil updateUser saat disimpan", async () => {
    const user = userEvent.setup();
    mockUpdateUser.mockResolvedValueOnce({
      sys_user_id: 4,
      username: "pentester.budi",
      email: "budi.updated@vapt.local",
      role_id: 4,
    });

    renderComponent();
    await screen.findByText("Budi Santoso");

    await pickRowAction("pentester.budi", "Edit");

    expect(screen.getByRole("heading", { name: /edit user/i })).toBeInTheDocument();

    const emailInput = screen.getByDisplayValue("budi@vapt.local");
    await user.clear(emailInput);
    await user.type(emailInput, "budi.updated@vapt.local");

    const saveBtn = screen.getByRole("button", { name: /save changes/i });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledWith(4, expect.objectContaining({
        email: "budi.updated@vapt.local",
      }));
    });
  });

  it("menyaring daftar pengguna saat mengetik di search input", async () => {
    const user = userEvent.setup();
    renderComponent();
    expect(await screen.findByText("Super Admin")).toBeInTheDocument();
    expect(screen.getByText("Budi Santoso")).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: "Search users" });
    await user.type(searchInput, "budi");

    expect(screen.getByText("Budi Santoso")).toBeInTheDocument();
    expect(screen.queryByText("Super Admin")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 2 users")).toBeInTheDocument();
  });
});
