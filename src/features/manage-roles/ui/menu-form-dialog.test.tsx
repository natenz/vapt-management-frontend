import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/api";
import { MenuFormDialog } from "./menu-form-dialog";

const api = vi.hoisted(() => ({ listServerRoutes: vi.fn(), createMenu: vi.fn() }));
vi.mock("@/entities/user", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/user")>()), ...api }));

const free = [
  { method: "GET", path: "/audit-logs" },
  { method: "POST", path: "/audit-logs" },
  { method: "DELETE", path: "/audit-logs/:id" },
];

// Radix Checkbox di dalam form memakai ResizeObserver, yang tidak ada di jsdom.
beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

beforeEach(() => {
  api.listServerRoutes.mockReset().mockResolvedValue(free);
  api.createMenu.mockReset().mockResolvedValue({ menu_key: "custom_audit_log", menu_name: "Audit Log", built_in: false, routes: [] });
});

function show() {
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MenuFormDialog open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return { person: userEvent.setup(), onOpenChange };
}
const addButton = () => screen.getByRole("button", { name: "Add menu" });
const route = (name: string) => screen.getByRole("checkbox", { name });
const action = (name: string) => screen.getByRole("combobox", { name: `Action for ${name}` });

describe("MenuFormDialog", () => {
  it("server belum punya fitur baru: hanya penjelasan, dan menu tidak bisa dibuat", async () => {
    api.listServerRoutes.mockResolvedValue([]);
    show();
    expect(await screen.findByText("The server has no new feature yet")).toBeInTheDocument();
    expect(addButton()).toBeDisabled();
    expect(screen.queryByLabelText("Menu name")).not.toBeInTheDocument();
  });

  it("route yang ditemukan sudah tercentang dengan aksi sesuai method-nya", async () => {
    show();
    await screen.findByLabelText("Menu name");
    for (const [name, word] of [
      ["GET /audit-logs", "read"],
      ["POST /audit-logs", "create"],
      ["DELETE /audit-logs/:id", "delete"],
    ] as const) {
      expect(route(name)).toBeChecked();
      expect(action(name)).toHaveValue(word);
    }
  });

  it("tombolnya mati sampai ada nama dan minimal satu route", async () => {
    const { person } = show();
    const name = await screen.findByLabelText("Menu name");
    expect(addButton()).toBeDisabled();
    await person.type(name, "Audit Log");
    expect(addButton()).toBeEnabled();
    for (const { method, path } of free) await person.click(route(`${method} ${path}`));
    expect(addButton()).toBeDisabled();
  });

  it("mengirim nama, halaman, dan route yang dipilih, lalu menutup", async () => {
    const { person, onOpenChange } = show();
    await person.type(await screen.findByLabelText("Menu name"), " Audit Log ");
    await person.type(screen.getByLabelText("Page (optional)"), "/audit-log");
    await person.click(route("DELETE /audit-logs/:id"));
    await person.selectOptions(action("POST /audit-logs"), "approve");
    await person.click(addButton());
    await waitFor(() =>
      expect(api.createMenu).toHaveBeenCalledWith({
        name: "Audit Log",
        url: "/audit-log",
        routes: [
          { method: "GET", path: "/audit-logs", action: "read" },
          { method: "POST", path: "/audit-logs", action: "approve" },
        ],
      }),
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("halaman yang dikosongkan tidak dikirim", async () => {
    const { person } = show();
    await person.type(await screen.findByLabelText("Menu name"), "Audit Log");
    await person.click(addButton());
    await waitFor(() => expect(api.createMenu).toHaveBeenCalled());
    expect(api.createMenu.mock.calls[0]![0]).not.toHaveProperty("url");
  });

  it("penolakan server tampil dan dialognya tetap terbuka", async () => {
    api.createMenu.mockRejectedValue(new ApiError("A menu with that name already exists.", 409));
    const { person, onOpenChange } = show();
    await person.type(await screen.findByLabelText("Menu name"), "Catalog");
    await person.click(addButton());
    expect(await screen.findByText("A menu with that name already exists.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("menampilkan pesan kalau daftar route gagal dimuat", async () => {
    api.listServerRoutes.mockRejectedValue(new Error("boom"));
    show();
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(addButton()).toBeDisabled();
  });
});
