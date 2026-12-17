import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateProjectButton } from "./create-project-button";

const api = vi.hoisted(() => ({ listUsers: vi.fn(), getWorkload: vi.fn(), createProject: vi.fn() }));
vi.mock("@/entities/user", async (load) => ({ ...(await load<typeof import("@/entities/user")>()), listUsers: api.listUsers }));
vi.mock("@/entities/project", async (load) => ({
  ...(await load<typeof import("@/entities/project")>()),
  getWorkload: api.getWorkload,
  createProject: api.createProject,
}));

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

const person = (id: number, full_name: string) => ({ sys_user_id: id, username: full_name.toLowerCase(), profile: { user_id: id + 100, full_name } });
const byRole: Record<string, ReturnType<typeof person>[]> = {
  project_manager: [person(2, "Andi")],
  pentester: [person(5, "Budi")],
  technical_writer: [person(8, "Eka")],
};

beforeEach(() => {
  api.listUsers.mockReset().mockImplementation(async ({ role }: { role: string }) => byRole[role] ?? []);
  api.getWorkload.mockReset().mockResolvedValue({ 5: 6 });
  api.createProject.mockReset().mockResolvedValue({ project_id: 77 });
});

function mount(path = "/projects", props: { startOpen?: boolean; onClose?: () => void } = {}) {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/projects" element={<CreateProjectButton {...props} />} />
          <Route path="/projects/:projectId" element={<p>halaman detail proyek</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return user;
}

type User = ReturnType<typeof userEvent.setup>;
const openWizard = async (user: User) => {
  await user.click(screen.getByRole("button", { name: "Create Project Template" }));
  return screen.findByRole("dialog", { name: "Create Project Template" });
};
const currentStep = (dialog: HTMLElement) => within(dialog).getByRole("list", { name: "Steps" }).querySelector('[aria-current="step"]')!.textContent;
const next = (user: User, dialog: HTMLElement) => user.click(within(dialog).getByRole("button", { name: "Next" }));

async function fillInfo(user: User, dialog: HTMLElement, end = "2027-01-10") {
  await user.type(within(dialog).getByLabelText("Project name"), "Portal VAPT");
  await user.type(within(dialog).getByLabelText("Client name"), "Klien Contoh");
  await user.type(within(dialog).getByLabelText("Project code"), "skd");
  await user.type(within(dialog).getByLabelText("Start date"), "2026-12-20");
  await user.type(within(dialog).getByLabelText("End date"), end);
  await user.click(within(dialog).getByRole("combobox", { name: "Project Manager" }));
  await user.click(await screen.findByRole("option", { name: "Andi" }));
}

async function pickBudi(user: User, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole("combobox", { name: "Team members" }));
  await user.click(await screen.findByRole("option", { name: /Budi/ }));
}

describe("Wizard Create Project", () => {
  it("tidak ada form di halaman sampai tombolnya ditekan", async () => {
    const user = mount();
    expect(screen.queryByLabelText("Project name")).not.toBeInTheDocument();
    expect(api.listUsers).not.toHaveBeenCalled();
    const dialog = await openWizard(user);
    expect(currentStep(dialog)).toContain("Project information");
  });

  it("Next di langkah 1 menahan isian yang belum lengkap, dan pesannya hilang sesudah diisi", async () => {
    const user = mount();
    const dialog = await openWizard(user);
    await next(user, dialog);
    expect(await within(dialog).findByText("Project name is required")).toBeInTheDocument();
    expect(currentStep(dialog)).toContain("Project information");
    await user.type(within(dialog).getByLabelText("Project name"), "Portal");
    await waitFor(() => expect(within(dialog).queryByText("Project name is required")).not.toBeInTheDocument());
  });

  it("tanggal selesai sebelum tanggal mulai ditolak di langkah 1", async () => {
    const user = mount();
    const dialog = await openWizard(user);
    await fillInfo(user, dialog, "2026-12-01");
    await next(user, dialog);
    expect(await within(dialog).findByText("The end date must be after the start date")).toBeInTheDocument();
    expect(currentStep(dialog)).toContain("Project information");
  });

  it("tiga langkah lalu Save as Draft membuat proyek dan membuka halamannya", async () => {
    const user = mount();
    const dialog = await openWizard(user);
    await fillInfo(user, dialog);
    await next(user, dialog);
    await waitFor(() => expect(currentStep(dialog)).toContain("Scope & authorization"));
    await user.type(within(dialog).getByLabelText("Scope limits"), "Staging only");
    await next(user, dialog);
    await waitFor(() => expect(currentStep(dialog)).toContain("Team members"));

    // Kembali ke langkah sebelumnya tidak menghilangkan isian.
    await user.click(within(dialog).getByRole("button", { name: "Back" }));
    expect(within(dialog).getByLabelText("Scope limits")).toHaveValue("Staging only");
    await next(user, dialog);

    await user.click(await within(dialog).findByRole("button", { name: "Save as Draft" }));
    expect(await within(dialog).findByText("Choose at least one team member")).toBeInTheDocument();
    expect(api.createProject).not.toHaveBeenCalled();

    await pickBudi(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Save as Draft" }));
    await waitFor(() =>
      expect(api.createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          project_name: "Portal VAPT", client_name: "Klien Contoh", project_code: "SKD", start_date: "2026-12-20", end_date: "2027-01-10",
          pm_id: 2, resource_user_ids: [105], scope_notes: "Staging only", test_method: "black_box", projected_mandays: 0,
        }),
      ),
    );
    expect(await screen.findByText("halaman detail proyek")).toBeInTheDocument();
  });

  it("gagal menyimpan: pesan dari server tampil dan wizard tetap terbuka", async () => {
    api.createProject.mockRejectedValue(new Error("Project code is already used."));
    const user = mount();
    const dialog = await openWizard(user);
    await fillInfo(user, dialog);
    await next(user, dialog);
    await next(user, await screen.findByRole("dialog", { name: "Create Project Template" }));
    await pickBudi(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Save as Draft" }));
    expect(await within(dialog).findByText("Project code is already used.")).toBeInTheDocument();
  });

  it("Cancel tanpa isian langsung menutup", async () => {
    const onClose = vi.fn();
    const user = mount("/projects", { onClose });
    const dialog = await openWizard(user);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onClose).toHaveBeenCalled();
  });

  it("Cancel atau Escape sesudah mengisi bertanya dulu", async () => {
    const user = mount();
    const dialog = await openWizard(user);
    await user.type(within(dialog).getByLabelText("Project name"), "Portal");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    let confirm = await screen.findByRole("dialog", { name: "Discard this project?" });
    await user.click(within(confirm).getByRole("button", { name: "Keep editing" }));
    expect(within(dialog).getByLabelText("Project name")).toHaveValue("Portal");

    await user.keyboard("{Escape}");
    confirm = await screen.findByRole("dialog", { name: "Discard this project?" });
    await user.click(within(confirm).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const again = await openWizard(user);
    expect(within(again).getByLabelText("Project name")).toHaveValue("");
  });

  it("tanggal dari tautan (?mulai & ?selesai) mengisi form, dan startOpen membukanya langsung", async () => {
    mount("/projects?mulai=2026-12-22&selesai=2026-12-30", { startOpen: true });
    const dialog = await screen.findByRole("dialog", { name: "Create Project Template" });
    expect(within(dialog).getByLabelText("Start date")).toHaveValue("2026-12-22");
    expect(within(dialog).getByLabelText("End date")).toHaveValue("2026-12-30");
  });
});
