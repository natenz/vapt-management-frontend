import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { ProjectAssetsTab } from "./assets-tab";
import { ProjectFindingsTab } from "./findings-tab";
import { ProjectLayout } from "./project-layout";
import { ProjectScheduleTab } from "./schedule-tab";
import { ProjectSummaryTab } from "./summary-tab";

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

vi.mock("@svar-ui/react-gantt", () => ({
  Gantt: () => <div data-testid="gantt" />,
  Willow: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  locateTask: () => null,
}));
vi.mock("@svar-ui/react-gantt/all.css", () => ({}));

let mockProjectDetail: ProjectDetail;
const baseProjectDetail: ProjectDetail = {
  project_id: 7,
  project_name: "Audit Keamanan Portal",
  client_name: "Telkom Corporate",
  start_date: "2026-11-01",
  end_date: "2026-11-30",
  total_mandays: 20,
  pm_id: 3,
  pm: {
    sys_user_id: 3,
    username: "pm.andi",
    email: "pm.andi@telkom.co.id",
    role: { role_name: "project_manager" },
    profile: { user_id: 3, full_name: "Andi Saputra" },
  },
  status: { status_process_id: 2, status_name: "Scoping" },
  resources: [
    {
      resource_id: 1,
      user_id: 5,
      user: {
        sys_user_id: 5,
        full_name: "Budi Santoso",
        sys_user: {
          sys_user_id: 5,
          username: "pentester.budi",
          profile: { user_id: 5, full_name: "Budi Santoso" },
        },
      },
    },
  ],
  assets: [
    {
      assets_id: 10,
      asset_name: "Web Portal",
      asset_type: "Web Application",
      mandays: 10,
    },
  ],
  mandays: [
    {
      mandays_id: 100,
      asset_id: 10,
      pentester_id: 5,
      allocated_mandays: 10,
      start_date: "2026-11-05",
      end_date: "2026-11-15",
    },
  ],
  stages: [],
} as unknown as ProjectDetail;

vi.mock("@/entities/project", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/project")>();
  return {
    ...actual,
    getProject: vi.fn().mockImplementation(async () => mockProjectDetail),
    listStatuses: vi.fn().mockResolvedValue([
      { status_process_id: 1, status_name: "Draft" },
      { status_process_id: 2, status_name: "Scoping" },
      { status_process_id: 3, status_name: "Assessment" },
    ]),
  };
});

const findingApi = vi.hoisted(() => ({
  listFindings: vi.fn(async () => [
    {
      vulna_id: 1, project_id: 7, asset_id: 10, pentester_id: 5, custom_title: "SQLi login",
      severity: "high", status: "open", evidences: [],
    },
  ]),
}));
vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  listFindings: findingApi.listFindings,
}));

const calendarApi = vi.hoisted(() => ({
  getCalendar: vi.fn(async () => ({
    from: "2026-11-01",
    to: "2026-11-30",
    holidays: [],
    people: [
      {
        sys_user_id: 5, name: "Budi Santoso", workdays: 20,
        bookings: [
          {
            mandays_id: 100, project_id: 7, project_name: "Audit Keamanan Portal", project_code: "P7", asset_name: "Web Portal",
            start_date: "2026-11-05", end_date: "2026-11-15", allocated_mandays: 10, masked: false, warnings: ["other_project", "exceeds_workdays"],
          },
        ],
      },
    ],
  })),
}));
vi.mock("@/entities/calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/calendar")>()),
  getCalendar: calendarApi.getCalendar,
}));

function mount(role: string, sysUserId: number, project: Partial<ProjectDetail> = {}, path = "/projects/7") {
  mockProjectDetail = { ...baseProjectDetail, ...project } as ProjectDetail;
  useSession.setState({
    token: "t",
    user: sessionUserFor(role as BuiltInRole, sysUserId),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/projects/:projectId" element={<ProjectLayout />}>
            <Route index element={<ProjectSummaryTab />} />
            <Route path="assets" element={<ProjectAssetsTab />} />
            <Route path="schedule" element={<ProjectScheduleTab />} />
            <Route path="findings" element={<ProjectFindingsTab />} />
            <Route path="report" element={<p>Isi report</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const status = (status_name: string) => ({ status: { status_process_id: 1, status_name } });
const tabBar = () => screen.getByRole("navigation", { name: "Project sections" });
const tab = (name: string | RegExp) => within(tabBar()).getByRole("link", { name });
const findTabBar = () => screen.findByRole("navigation", { name: "Project sections" });

describe("Sub menu proyek", () => {
  it("memberi icon pada setiap tab tanpa mengubah nama tautannya", async () => {
    mount("tech_lead", 1, status("Remediasi"));
    await findTabBar();
    const links = within(tabBar()).getAllByRole("link");
    expect(links.map((a) => a.textContent?.replace(/\d+$/, ""))).toEqual([
      "Summary", "Asset", "Schedule", "Findings", "Report",
    ]);
    for (const link of links) {
      expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });
});

describe("Hapus proyek", () => {
  it("tombolnya ada di Summary untuk yang punya hak delete saja", async () => {
    mount("tech_lead", 1, status("Remediasi"));
    await findTabBar();
    expect(screen.getByRole("button", { name: "Delete project" })).toBeInTheDocument();
  });

  it("PM tidak melihatnya", async () => {
    mount("project_manager", 3, status("Remediasi"));
    await findTabBar();
    expect(screen.queryByRole("button", { name: "Delete project" })).not.toBeInTheDocument();
  });
});

describe("Sub menu proyek ikut hak akses", () => {
  it("tab yang hak read-nya dimatikan tidak ditampilkan", async () => {
    mount("tech_lead", 1, status("Remediasi"));
    const user = useSession.getState().user!;
    const off = ["assets", "schedule", "findings"];
    act(() => useSession.setState({ user: { ...user, permissions: user.permissions!.map((p) => (off.includes(p.menu_key) ? { ...p, can_read: false } : p)) } }));
    await findTabBar();
    expect(within(tabBar()).getAllByRole("link").map((a) => a.textContent)).toEqual(["Summary", "Report"]);
  });
});

describe("Halaman proyek: alur 10 status (tanpa Planning)", () => {
  it.each(["Draft", "Scoping", "Assessment", "Analysis", "Initial Report", "Remediasi", "Retesting", "Final Report Drafting", "Final Presentation", "Done"])("PM pemilik dapat menambah asset saat %s", async (name) => {
    const user = userEvent.setup();
    mount("project_manager", 3, status(name), "/projects/7/assets");
    expect(await screen.findByRole("button", { name: "Add asset" })).toBeEnabled();
    await user.click(tab("Summary"));
    expect(screen.getByRole("button", { name: "Edit project mandays" })).toBeEnabled();
  });

  it("PM tidak mendapat kontrol asset untuk proyek PM lain", async () => {
    const user = userEvent.setup();
    mount("project_manager", 4, status("Done"), "/projects/7/assets");
    expect(await screen.findByRole("region", { name: "Asset" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add asset" })).not.toBeInTheDocument();
    await user.click(tab("Summary"));
    expect(screen.queryByRole("button", { name: "Edit project mandays" })).not.toBeInTheDocument();
  });

  it("Tech Lead: Draft langsung kickoff ke Scoping", async () => {
    mount("tech_lead", 1, status("Draft"));
    const kickoff = await screen.findByRole("button", { name: /Kick off project/ });
    expect(kickoff).toBeEnabled();
    expect(screen.queryByText(/Serahkan ke Project Manager/)).not.toBeInTheDocument();
  });

  it("PM: di Scoping mengelola asset, Mulai Assessment tertahan bila ada asset tanpa pentester", async () => {
    mount(
      "project_manager",
      3,
      {
        assets: [
          ...baseProjectDetail.assets,
          { assets_id: 11, asset_name: "API Mobile", asset_type: "API", mandays: 5 },
        ] as ProjectDetail["assets"],
      },
      "/projects/7/assets",
    );
    const start = await screen.findByRole("button", { name: /Start Assessment/ });
    expect(start).toBeDisabled();
    expect(screen.getByText(/Asset \"API Mobile\" has no pentester assigned/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Asset" })).getByText("API Mobile")).toBeInTheDocument();
  });

  it("PM: semua asset punya pentester, Mulai Assessment aktif", async () => {
    mount("project_manager", 3);
    expect(await screen.findByRole("button", { name: /Start Assessment/ })).toBeEnabled();
  });
});

describe("Halaman proyek: sub menu", () => {
  beforeEach(() => findingApi.listFindings.mockClear());

  it("tiap bagian punya tab dengan URL sendiri, dan yang aktif ditandai", async () => {
    const user = userEvent.setup();
    mount("tech_lead", 1, status("Initial Report"));
    await findTabBar();
    expect(within(tabBar()).getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Summary", "/projects/7"],
      ["Asset", "/projects/7/assets"],
      ["Schedule", "/projects/7/schedule"],
      ["Findings", "/projects/7/findings"],
      ["Report", "/projects/7/report"],
    ]);
    expect(tab("Summary")).toHaveAttribute("aria-current", "page");
    await user.click(tab("Asset"));
    expect(tab("Asset")).toHaveAttribute("aria-current", "page");
    expect(tab("Summary")).not.toHaveAttribute("aria-current");
  });

  it("Ringkasan memuat ringkasan, stage, dan tim, tanpa asset, jadwal, atau temuan", async () => {
    mount("tech_lead", 1);
    expect(await screen.findByRole("region", { name: "Project stage" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Team & mandays/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Asset" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("gantt")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Findings/ })).not.toBeInTheDocument();
  });

  it("status proyek tampil kecil di bawah nama, juga saat ada tombol pindah tahap", async () => {
    mount("project_manager", 3);
    const title = await screen.findByRole("heading", { level: 1, name: "Audit Keamanan Portal" });
    const badge = title.parentElement!.querySelector('[data-slot="project-status-chip"]');
    expect(badge).toHaveClass("text-xs");
    expect(await screen.findByRole("button", { name: /Start Assessment/ })).toBeInTheDocument();
  });

  it("judul dan tombol status tetap ada saat berpindah tab", async () => {
    const user = userEvent.setup();
    mount("project_manager", 3);
    await findTabBar();
    await user.click(tab("Schedule"));
    expect(await screen.findByTestId("gantt")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Audit Keamanan Portal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Assessment/ })).toBeEnabled();
    expect(screen.queryByRole("region", { name: "Project stage" })).not.toBeInTheDocument();
  });

  it("tab yang aktif digulir ke dalam pandangan (bilah tab bisa lebih lebar dari layar)", async () => {
    const user = userEvent.setup();
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    mount("technical_writer", 8, status("Done"), "/projects/7/report");
    await findTabBar();
    await waitFor(() => expect(scroll.mock.contexts).toContain(tab("Report")));
    await user.click(tab("Schedule"));
    await waitFor(() => expect(scroll.mock.contexts).toContain(tab("Schedule")));
    scroll.mockRestore();
  });

  // Selagi modal terbuka, halaman di belakangnya disembunyikan dari pembaca layar; `hidden` tetap melihatnya.
  const behind = (name: string | RegExp) =>
    within(screen.getByRole("navigation", { name: "Project sections", hidden: true })).getByRole("link", { name, hidden: true });

  it("membuka /findings langsung menampilkan modal Temuan di atas Summary", async () => {
    mount("tech_lead", 1, {}, "/projects/7/findings");
    expect(await screen.findByText("SQLi login")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Findings (1)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Project stage", hidden: true })).toBeInTheDocument();
    expect(behind(/^Findings/)).toHaveAttribute("aria-current", "page");
  });

  it("menutup modal Temuan kembali ke tab yang sedang dibuka", async () => {
    const user = userEvent.setup();
    mount("project_manager", 3);
    await findTabBar();
    await user.click(tab("Schedule"));
    expect(await screen.findByTestId("gantt")).toBeInTheDocument();

    await user.click(tab("Findings"));
    expect(await screen.findByRole("dialog", { name: /^Findings/ })).toBeInTheDocument();
    expect(screen.getByTestId("gantt")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(tab("Schedule")).toHaveAttribute("aria-current", "page");
  });

  it("jumlah temuan tampil di label tab setelah datanya ada, tanpa permintaan tambahan", async () => {
    const user = userEvent.setup();
    mount("tech_lead", 1);
    await findTabBar();
    expect(tab("Findings")).toBeInTheDocument();
    expect(findingApi.listFindings).not.toHaveBeenCalled();
    await user.click(tab("Findings"));
    await waitFor(() => expect(behind(/^Findings\s*1$/)).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(tab("Summary")).toHaveAttribute("aria-current", "page"));
    expect(tab(/^Findings\s*1$/)).toBeInTheDocument();
  });

  it.each([
    ["tech_lead", "Scoping", false],
    ["project_manager", "Assessment", false],
    ["tech_lead", "Initial Report", true],
    ["technical_writer", "Scoping", true],
  ])("tab Laporan untuk %s saat %s tampil: %s", async (role, name, visible) => {
    mount(role, 3, status(name));
    await findTabBar();
    expect(within(tabBar()).queryByRole("link", { name: "Report" }) !== null).toBe(visible);
  });

  it("URL laporan tetap bisa dibuka langsung meski tabnya disembunyikan (akses dijaga BE)", async () => {
    mount("tech_lead", 1, status("Scoping"), "/projects/7/report");
    expect(await screen.findByText("Isi report")).toBeInTheDocument();
  });
});

describe("Halaman proyek: ruang lingkup dan otorisasi", () => {
  const card = () => screen.findByRole("region", { name: "Scope & authorization" });
  const filled = { test_method: "white_box", scope_notes: "Hanya staging", rules_of_engagement: "Surat izin No. 12/2026\nJam kerja saja" };

  it.each(["pentester", "technical_writer", "tech_lead"])("%s melihat metode, batasan, dan RoE yang tersimpan", async (role) => {
    mount(role, 5, { ...status("Assessment"), ...filled });
    const region = await card();
    expect(within(region).getByText("White Box")).toBeInTheDocument();
    expect(region).toHaveTextContent("Hanya staging");
    expect(region).toHaveTextContent("Surat izin No. 12/2026");
    expect(region).toHaveTextContent("Jam kerja saja");
    expect(within(region).queryByText(/not filled in|authorization yet/i)).not.toBeInTheDocument();
  });

  it("proyek lama tanpa isian: Black Box, dan isian kosong ditandai belum diisi", async () => {
    mount("pentester", 5, status("Assessment"));
    const region = await card();
    expect(within(region).getByText("Black Box")).toBeInTheDocument();
    expect(within(region).getAllByText("Not filled in")).toHaveLength(2);
  });

  it("RoE kosong sebelum Assessment: peringatan lunak, dan Mulai Assessment tetap aktif", async () => {
    mount("project_manager", 3, status("Scoping"));
    const region = await card();
    expect(within(region).getByText(/before Assessment starts/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Assessment/ })).toBeEnabled();
  });

  it("RoE kosong sesudah Assessment berjalan: peringatan berganti kata, hilang di Done", async () => {
    mount("project_manager", 3, status("Analysis"));
    expect(await within(await card()).findByText(/Rules of engagement are not filled in/)).toBeInTheDocument();
  });

  it("tidak ada peringatan di proyek Done", async () => {
    mount("project_manager", 3, status("Done"));
    expect(within(await card()).queryByText(/Rules of engagement are not filled in|No client authorization yet/)).not.toBeInTheDocument();
  });

  it("tidak ada peringatan bila RoE sudah terisi", async () => {
    mount("project_manager", 3, { ...status("Scoping"), ...filled });
    expect(within(await card()).queryByText(/No client authorization yet/)).not.toBeInTheDocument();
  });

  it.each([
    ["tech_lead", "Draft", true],
    ["tech_lead", "Scoping", true],
    ["tech_lead", "Assessment", false],
    ["project_manager", "Assessment", true],
    ["project_manager", "Final Presentation", true],
    ["project_manager", "Done", false],
    ["pentester", "Draft", false],
  ])("%s di %s dapat mengubah: %s", async (role, name, canEdit) => {
    mount(role, role === "tech_lead" ? 1 : role === "project_manager" ? 3 : 5, status(name));
    const region = await card();
    expect(within(region).queryByRole("button", { name: "Edit scope" }) !== null).toBe(canEdit);
  });

  it("PM proyek lain tidak dapat mengubah", async () => {
    mount("project_manager", 4, status("Assessment"));
    expect(within(await card()).queryByRole("button", { name: "Edit scope" })).not.toBeInTheDocument();
  });
});

describe("Halaman proyek: isi", () => {
  it("dari status memuat sampai selesai tanpa error, ringkasannya terisi", async () => {
    mount("tech_lead", 1);

    // Memastikan transisi dari loading skeleton ke loaded UI berjalan tanpa crash
    await waitFor(() => {
      expect(screen.getByText("Audit Keamanan Portal")).toBeInTheDocument();
    });

    expect(await screen.findByText("Andi Saputra")).toBeInTheDocument();
    expect(screen.getByText("20 md")).toBeInTheDocument();
    expect(screen.getByText(/1 asset · 1 person/)).toBeInTheDocument();
  });

  it("tech lead melihat badge Bentrok pada penugasan yang punya peringatan jadwal", async () => {
    calendarApi.getCalendar.mockClear();
    mount("tech_lead", 2, {}, "/projects/7/assets");
    const asset = await screen.findByRole("region", { name: "Asset" });
    const badge = await within(asset).findByText("Conflict");
    expect(badge.closest("[title]")).toHaveAttribute("title", "Another project, MD > working days");
    expect(calendarApi.getCalendar).toHaveBeenCalledWith({ from: "2026-11-01", to: "2026-11-30", project_id: 7 });
  });

  it("technical writer tidak meminta data kalender", async () => {
    calendarApi.getCalendar.mockClear();
    mount("technical_writer", 8, {}, "/projects/7/assets");
    await screen.findByRole("region", { name: "Asset" });
    expect(calendarApi.getCalendar).not.toHaveBeenCalled();
  });
});

describe("Peringatan tahap lewat jadwal", () => {
  it("memakai label Inggris, bukan nama status tersimpan", async () => {
    mount("tech_lead", 1, {
      ...status("Remediasi"),
      stages: [{ stage_name: "Remediasi", end_date: "2020-01-01" }] as unknown as ProjectDetail["stages"],
    });
    expect(await screen.findByText("Stage Remediation behind schedule")).toBeInTheDocument();
  });
});
