import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import { RoleSwitcher } from "./role-switcher";

const switchRole = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ switchRole }));

const pentester = { role_id: 4, role_name: "pentester" };
const writer = { role_id: 5, role_name: "technical_writer" };
const user = { sys_user_id: 9, username: "dimas", email: "d@x.id", role_id: 4, role: pentester, default_role_id: 4 };

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  switchRole.mockReset();
});

function renderWith(roles: (typeof pentester)[]) {
  useSession.setState({ token: "t", expiresAt: "2999-01-01T00:00:00Z", user: { ...user, roles } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/projects"]}>
        <RoleSwitcher />
        <Routes>
          <Route path="/projects" element={<p>Halaman proyek</p>} />
          <Route path="/dashboard" element={<p>Halaman dashboard</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RoleSwitcher", () => {
  it("hanya menampilkan nama role bila user punya satu role", () => {
    renderWith([pentester]);
    expect(screen.getByText("Pentester")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("mengganti role: memakai sesi baru dan kembali ke dashboard", async () => {
    switchRole.mockResolvedValue({
      access_token: "baru",
      expires_at: "2999-01-01T00:00:00Z",
      user: { ...user, role_id: 5, role: writer, roles: [pentester, writer] },
    });
    const person = userEvent.setup();
    renderWith([pentester, writer]);

    await person.click(screen.getByRole("button", { name: "Role: Pentester. Switch role" }));
    expect(screen.getByRole("menuitemradio", { name: /Pentester.*Default/ })).toHaveAttribute("aria-checked", "true");
    await person.click(screen.getByRole("menuitemradio", { name: "Tech Writer" }));

    await waitFor(() => expect(screen.getByText("Halaman dashboard")).toBeInTheDocument());
    expect(switchRole).toHaveBeenCalledWith(5);
    expect(useSession.getState().token).toBe("baru");
    expect(screen.getByRole("button", { name: "Role: Tech Writer. Switch role" })).toBeInTheDocument();
  });

  it("memilih role yang sedang aktif tidak melakukan apa-apa", async () => {
    const person = userEvent.setup();
    renderWith([pentester, writer]);
    await person.click(screen.getByRole("button", { name: "Role: Pentester. Switch role" }));
    await person.click(screen.getByRole("menuitemradio", { name: /Pentester/ }));
    expect(switchRole).not.toHaveBeenCalled();
  });
});
