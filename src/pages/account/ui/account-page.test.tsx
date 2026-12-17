import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { permissionsFor } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import type { User } from "@/entities/user";
import { AccountPage } from "./account-page";

const mockSuperadmin: User = {
  sys_user_id: 1,
  username: "superadmin",
  email: "superadmin@vapt.local",
  role_id: 1,
  role: { role_id: 1, role_name: "super_admin" },
  permissions: permissionsFor("super_admin"),
  profile: { user_id: 1, full_name: "Super Admin", department: "IT Security", phone_number: "0811111111" },
};

const mockPentester: User = {
  sys_user_id: 4,
  username: "pentester.budi",
  email: "budi@vapt.local",
  role_id: 4,
  role: { role_id: 4, role_name: "pentester" },
  profile: { user_id: 4, full_name: "Budi Santoso", department: "Offensive Security", phone_number: "081234567890" },
};

const mockUpdateUser = vi.fn();
const mockChangePassword = vi.fn();

vi.mock("@/entities/user", () => ({
  updateUser: (...args: unknown[]) => mockUpdateUser(...args),
}));

vi.mock("@/features/auth", () => ({
  me: async () => mockSuperadmin,
  changePassword: (...args: unknown[]) => mockChangePassword(...args),
}));

describe("AccountPage", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    useSession.getState().setSession({
      access_token: "token",
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      user: mockSuperadmin,
    });
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <AccountPage />
      </QueryClientProvider>,
    );

  const heading = (name: string) => screen.findByRole("heading", { name });
  const openDialog = async (user: ReturnType<typeof userEvent.setup>, button: string, title: string) => {
    await user.click(screen.getByRole("button", { name: button }));
    return screen.findByRole("dialog", { name: title });
  };

  it("merender informasi akun sebagai teks, tanpa form di halaman", async () => {
    renderComponent();
    expect(await heading("Super Admin")).toBeInTheDocument();
    expect(screen.getByText("@superadmin")).toBeInTheDocument();
    expect(screen.getByText("Superadmin")).toBeInTheDocument();
    expect(screen.getByText("superadmin@vapt.local")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Enter your current password")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit profile" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change password" })).toBeInTheDocument();
  });

  it("tombol Edit profile mengikuti hak ubah user, bukan nama role", async () => {
    useSession.setState({ user: withoutRights(mockSuperadmin, "users", "can_update") });
    renderComponent();
    expect(await heading("Super Admin")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
  });

  it("Superadmin mengedit profil lewat popup, yang menutup sesudah tersimpan", async () => {
    const user = userEvent.setup();
    mockUpdateUser.mockResolvedValueOnce({
      ...mockSuperadmin,
      profile: { ...mockSuperadmin.profile!, full_name: "Super Admin Updated" },
    });

    renderComponent();
    await heading("Super Admin");
    const dialog = await openDialog(user, "Edit profile", "Edit profile");
    const nameInput = within(dialog).getByLabelText("Full Name");
    expect(within(dialog).getByRole("button", { name: "Save Changes" })).toBeDisabled();
    await user.clear(nameInput);
    await user.type(nameInput, "Super Admin Updated");
    await user.click(within(dialog).getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledWith(1, expect.objectContaining({ full_name: "Super Admin Updated" }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("Cancel membuang isian profil; dibuka lagi isinya data tersimpan", async () => {
    const user = userEvent.setup();
    renderComponent();
    await heading("Super Admin");
    let dialog = await openDialog(user, "Edit profile", "Edit profile");
    await user.type(within(dialog).getByLabelText("Full Name"), " diubah");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    dialog = await openDialog(user, "Edit profile", "Edit profile");
    expect(within(dialog).getByLabelText("Full Name")).toHaveValue("Super Admin");
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("non-superadmin hanya melihat profil, dengan keterangan siapa yang mengubah", async () => {
    useSession.getState().setSession({
      access_token: "token",
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      user: mockPentester,
    });

    // Mock me return pentester
    const authModule = await import("@/features/auth");
    vi.spyOn(authModule, "me").mockResolvedValueOnce(mockPentester);

    renderComponent();
    expect(await heading("Budi Santoso")).toBeInTheDocument();
    expect(screen.getByText("Pentester")).toBeInTheDocument();
    expect(screen.getByText(/Profile changes.*managed by the Superadmin/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change password" })).toBeInTheDocument();
  });

  const fillPasswords = async (user: ReturnType<typeof userEvent.setup>, confirm: string) => {
    const dialog = await openDialog(user, "Change password", "Change password");
    await user.type(within(dialog).getByPlaceholderText("Enter your current password"), "Password123!");
    await user.type(within(dialog).getByPlaceholderText("Enter the new password"), "PasswordBaru456!");
    await user.type(within(dialog).getByPlaceholderText("Repeat the new password"), confirm);
    await user.click(within(dialog).getByRole("button", { name: "Update Password" }));
    return dialog;
  };

  it("user memperbarui password lewat popup, dengan verifikasi password lama", async () => {
    const user = userEvent.setup();
    mockChangePassword.mockResolvedValueOnce({});
    renderComponent();
    await heading("Super Admin");
    await fillPasswords(user, "PasswordBaru456!");

    await waitFor(() => {
      expect(mockChangePassword).toHaveBeenCalledWith({ old_password: "Password123!", new_password: "PasswordBaru456!" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("menolak submit jika konfirmasi password baru tidak cocok, dan isiannya tidak tersimpan sesudah ditutup", async () => {
    const user = userEvent.setup();
    renderComponent();
    await heading("Super Admin");
    let dialog = await fillPasswords(user, "PasswordBeda999!");

    expect(await within(dialog).findByText("The new password confirmation does not match")).toBeInTheDocument();
    expect(mockChangePassword).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    dialog = await openDialog(user, "Change password", "Change password");
    expect(within(dialog).getByPlaceholderText("Enter your current password")).toHaveValue("");
  });
});
