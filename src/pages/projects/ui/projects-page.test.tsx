import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { ProjectsPage } from "./projects-page";

const mockResources = [
  {
    resource_id: 101,
    user_id: 201,
    user: {
      user_id: 201,
      full_name: "Budi Santoso",
      sys_user_id: 201,
      sys_user: {
        sys_user_id: 201,
        username: "budi",
        email: "budi@vapt.local",
        role_id: 5,
        role: { role_id: 5, role_name: "technical_writer" },
      },
    },
  },
  {
    resource_id: 102,
    user_id: 202,
    user: {
      user_id: 202,
      full_name: "Aldi Pratama",
      sys_user_id: 202,
      sys_user: {
        sys_user_id: 202,
        username: "aldi",
        email: "aldi@vapt.local",
        role_id: 4,
        role: { role_id: 4, role_name: "pentester" },
      },
    },
  },
  {
    resource_id: 103,
    user_id: 300,
    user: {
      user_id: 300,
      full_name: "PM Sari",
      sys_user_id: 300,
      sys_user: {
        sys_user_id: 300,
        username: "pm.sari",
        email: "pm.sari@vapt.local",
        role_id: 3,
        role: { role_id: 3, role_name: "project_manager" },
      },
    },
  },
];

const mockProjects = [
  {
    project_id: 1,
    project_name: "VAPT Internet Banking",
    client_name: "Bank Telkom",
    start_date: "2026-01-01",
    end_date: "2026-01-30",
    total_mandays: 15,
    pm: { profile: { full_name: "Andi Wijaya" } },
    status: { status_process_id: 11, status_name: "Done" },
    resources: mockResources,
    assets: [
      { assets_id: 1, asset_name: "Web Banking", asset_type: "Web App", domain: "ib.example.com", mandays: 8, pentesters: ["Budi Santoso"] },
      { assets_id: 2, asset_name: "Banking API", asset_type: "api", mandays: 5, pentesters: [] },
      { assets_id: 3, asset_name: "Android Banking", asset_type: "mobile" },
    ],
  },
  {
    project_id: 2,
    project_name: "VAPT Mobile Banking",
    client_name: "Telkom Fin",
    start_date: "2026-02-01",
    end_date: "2026-02-28",
    total_mandays: 12,
    pm: { profile: { full_name: "Sari Indah" } },
    status: { status_process_id: 8, status_name: "Retesting" },
    resources: mockResources,
    assets: [],
  },
];

// SVAR Gantt membutuhkan layout browser; di jsdom diganti stub sederhana
vi.mock("@svar-ui/react-gantt", () => ({
  Willow: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  locateTask: () => null,
  Gantt: ({ tasks }: { tasks: { id: string; text: string }[] }) => (
    <div data-testid="gantt">
      {tasks.map((t) => (
        <span key={t.id}>{t.text}</span>
      ))}
    </div>
  ),
}));
vi.mock("@svar-ui/react-gantt/all.css", () => ({}));

vi.mock("@/entities/project", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/project")>()),
  listProjects: async () => ({
    data: mockProjects,
    meta: { page: 1, limit: 100, total: 2 },
  }),
  listAllProjects: async () => ({
    data: mockProjects,
    meta: { page: 1, limit: 100, total: 2 },
  }),
  listResources: async () => mockResources,
  listStatuses: async () => [
    { status_process_id: 11, status_name: "Done" },
    { status_process_id: 8, status_name: "Retesting" },
  ],
}));

function renderPage(roleName: "super_admin" | "tech_lead" | "project_manager" | "pentester" | "technical_writer" = "super_admin") {
  useSession.setState({
    token: "token",
    user: sessionUserFor(roleName, 1),
  });

  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProjectsPage - filter tabel", () => {
  // Radix Select/DropdownMenu membutuhkan API yang tidak tersedia di jsdom
  beforeAll(() => {
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
  });

  const rowNames = () =>
    screen
      .queryAllByRole("link")
      .map((a) => a.textContent)
      .filter((t) => t?.startsWith("VAPT"));

  it("pencarian menyaring baris dan menampilkan ringkasan hasil", async () => {
    renderPage();
    await screen.findByText("VAPT Mobile Banking");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search projects" }), {
      target: { value: "mobile" },
    });

    expect(rowNames()).toEqual(["VAPT Mobile Banking"]);
    expect(screen.getByText("Showing 1 of 2 projects")).toBeInTheDocument();
  });

  it("filter status multi-pilih dan tombol reset", async () => {
    renderPage();
    await screen.findByText("VAPT Mobile Banking");

    fireEvent.keyDown(screen.getByRole("button", { name: "Filter Status" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: /^Done/ }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    expect(rowNames()).toEqual(["VAPT Internet Banking"]);
    expect(screen.getByRole("button", { name: "Filter Status: Done" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(rowNames()).toHaveLength(2);
    expect(screen.getByText("2 projects")).toBeInTheDocument();
  });

  it("menampilkan empty state dengan aksi reset saat tidak ada hasil", async () => {
    renderPage();
    await screen.findByText("VAPT Mobile Banking");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search projects" }), {
      target: { value: "tidak-ada" },
    });

    expect(screen.getByText("No matching projects")).toBeInTheDocument();
    const resetButtons = screen.getAllByRole("button", { name: "Reset filters" });
    fireEvent.click(resetButtons[resetButtons.length - 1]!);
    expect(rowNames()).toHaveLength(2);
  });

  it("filter Client punya kotak pencarian", async () => {
    renderPage();
    await screen.findByText("VAPT Mobile Banking");
    fireEvent.click(screen.getByRole("button", { name: "Filter Client" }));
    const search = await screen.findByRole("searchbox", { name: "Search Client" });
    fireEvent.change(search, { target: { value: "fin" } });
    expect(screen.queryByRole("checkbox", { name: /Bank Telkom/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Telkom Fin/ }));
    expect(rowNames()).toEqual(["VAPT Mobile Banking"]);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No matches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(rowNames()).toHaveLength(2);
  });

  it("tampilan Timeline menyembunyikan grafik dan tabel; Overview menampilkannya kembali", async () => {
    const { container } = renderPage();
    await screen.findByText("VAPT Mobile Banking");

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Timeline" }), { button: 0 });

    expect(container.querySelector('[data-slot="project-timeline"]')).toBeInTheDocument();
    expect(container.querySelector("table")).toBeNull();
    expect(screen.queryByRole("searchbox", { name: "Search projects" })).toBeNull();
    expect(container.querySelector('[data-slot="project-schedule-chart"]')).toBeNull();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Overview" }), { button: 0 });
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(screen.getByText("VAPT Mobile Banking")).toBeInTheDocument();
  });

  it("menyediakan dropdown jumlah baris per halaman", async () => {
    renderPage();
    await screen.findByText("VAPT Mobile Banking");

    const pageSize = screen.getByRole("combobox", { name: "Rows per page" });
    expect(pageSize).toHaveTextContent("20");

    fireEvent.keyDown(pageSize, { key: "Enter" });
    expect(await screen.findByRole("option", { name: "10" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "50" }));
    expect(screen.getByRole("combobox", { name: "Rows per page" })).toHaveTextContent(
      "50",
    );
  });
});

describe("ProjectsPage", () => {
  it("menggunakan label Projects untuk Tech Lead", async () => {
    renderPage("tech_lead");
    await screen.findByText("VAPT Mobile Banking");

    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search projects" })).toBeInTheDocument();
    expect(screen.getByText("2 projects")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Project Template" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("alamat /projects/new membuka wizard di atas daftar proyek; ditutup kembali ke /projects", async () => {
    useSession.setState({ token: "token", user: sessionUserFor("tech_lead", 1) });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/projects/new"]}>
          <Routes>
            <Route path="/projects" element={<p>daftar proyek saja</p>} />
            <Route path="/projects/new" element={<ProjectsPage startCreating />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Create Project Template" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("daftar proyek saja")).toBeInTheDocument();
  });

  it("menggunakan label Projects untuk Project Manager", async () => {
    renderPage("project_manager");
    await screen.findByText("VAPT Mobile Banking");

    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search projects" })).toBeInTheDocument();
    expect(screen.getByText("2 projects")).toBeInTheDocument();
  });

  it("menggunakan label Projects tanpa deskripsi untuk Pentester", async () => {
    renderPage("pentester");
    await screen.findByText("VAPT Mobile Banking");

    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.queryByText("Projects you can open.")).not.toBeInTheDocument();
  });

  it("menggunakan label Projects tanpa deskripsi untuk Technical Writer", async () => {
    renderPage("technical_writer");
    await screen.findByText("VAPT Mobile Banking");

    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.queryByText("Projects you can open.")).not.toBeInTheDocument();
  });

  it("merender judul halaman Proyek tanpa logo", () => {
    renderPage();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Project");
    expect(heading.querySelector("svg")).toBeNull();
  });

  it("merender setiap judul kolom tabel dengan ikon representatif di sebelah kiri", async () => {
    const { container } = renderPage();
    const thead = container.querySelector("thead");
    expect(thead).not.toBeNull();

    const ths = thead!.querySelectorAll("th");
    expect(ths.length).toBe(8);

    const theadScope = within(thead!);
    expect(theadScope.getByText("Project")).toBeInTheDocument();
    expect(theadScope.getByText("Client")).toBeInTheDocument();
    expect(theadScope.getByText("Assets")).toBeInTheDocument();
    expect(theadScope.getByText("Start date")).toBeInTheDocument();
    expect(theadScope.getByText("End date")).toBeInTheDocument();
    expect(theadScope.getByText("Mandays")).toBeInTheDocument();
    expect(theadScope.getByText("Resources")).toBeInTheDocument();
    expect(theadScope.getByText("Status")).toBeInTheDocument();

    // Setiap th memiliki SVG icon
    ths.forEach((th) => {
      expect(th.querySelector("svg")).not.toBeNull();
    });
  });

  it("menampilkan asset tiap proyek, dua pertama lalu sisanya di popover", async () => {
    renderPage("tech_lead");
    const row = (await screen.findByText("VAPT Internet Banking")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Web Banking")).toBeInTheDocument();
    expect(within(row).getByText("Banking API")).toBeInTheDocument();
    expect(within(row).queryByText("Android Banking")).not.toBeInTheDocument();
    expect(within(row).getByLabelText("Web App")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Show all 3 assets of VAPT Internet Banking" }));
    const popover = within(await screen.findByRole("dialog"));
    expect(popover.getByText("VAPT Internet Banking · 3 assets")).toBeInTheDocument();
    expect(popover.getByText("Android Banking")).toBeInTheDocument();
    expect(popover.getByText("Web App · ib.example.com")).toBeInTheDocument();
    expect(popover.getByText("8 MD · Budi Santoso")).toBeInTheDocument();
    expect(popover.getByText("5 MD · Not assigned")).toBeInTheDocument();
    // Asset tanpa detail (hak dibatasi server) cukup nama dan tipenya.
    expect(popover.getByText("Mobile App")).toBeInTheDocument();
    expect(popover.getByRole("link", { name: "Open asset Web Banking" })).toHaveAttribute("href", "/projects/1/assets");
    expect(within(row).getByText("1 Jan 2026")).toBeInTheDocument();
    expect(within(row).getByText("30 Jan 2026")).toBeInTheDocument();
    const empty = screen.getByText("VAPT Mobile Banking").closest("tr") as HTMLElement;
    expect(within(empty).getByText("No assets yet")).toBeInTheDocument();
  });

  it("merender status proyek sebagai blok warna penuh", async () => {
    renderPage();
    const doneText = await screen.findByText("Done");
    const chip = doneText.closest('[data-slot="project-status-chip"]');
    expect(chip).toHaveClass("bg-green-700", "text-white");
    // Di tabel dipakai ukuran kecil supaya barisnya ringkas.
    expect(chip).toHaveClass("text-xs");
  });

  it("pada role super_admin, kolom Resources mengikutsertakan PM dalam tim", async () => {
    renderPage();
    const resourceButtons = await screen.findAllByRole("button", {
      name: /View project resource info/i,
    });
    expect(resourceButtons.length).toBeGreaterThan(0);

    const firstBtn = resourceButtons[0];
    expect(firstBtn).toBeInTheDocument();
    // Pada super_admin, PM (Andi Wijaya -> AW) di-include dalam avatar stack
    expect(within(firstBtn!).getByText("AW")).toBeInTheDocument();
  });

  it("pada role project_manager, menampilkan kolom Resources dengan avatar anggota selain PM dan popover detail", async () => {
    useSession.setState({
      token: "token",
      user: sessionUserFor("project_manager", 300),
    });

    const { container } = render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Header harus Resources, bukan PM
    const thead = container.querySelector("thead");
    expect(within(thead!).getByText("Resources")).toBeInTheDocument();
    expect(within(thead!).queryByText("PM")).toBeNull();

    // Di baris tabel, tampil avatar stack (hanya memuat profil Budi dan Aldi, tidak memuat PM Sari)
    const resourceButtons = await screen.findAllByRole("button", {
      name: /View project resource info/i,
    });
    expect(resourceButtons.length).toBeGreaterThan(0);

    const firstBtn = resourceButtons[0];
    expect(firstBtn).toBeInTheDocument();
    // Budi (BS) dan Aldi (AP) ada di avatar stack
    expect(within(firstBtn!).getByText("BS")).toBeInTheDocument();
    expect(within(firstBtn!).getByText("AP")).toBeInTheDocument();
    // PM Sari (PS) tidak ada di avatar stack karena dia adalah user login
    expect(within(firstBtn!).queryByText("PS")).toBeNull();
  });
});
