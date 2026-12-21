import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { pickRowAction, rowActionLabels } from "@/shared/testing/row-actions";
import { FindingsPanel } from "./findings-panel";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

const findings = [
  { vulna_id: 1, project_id: 42, asset_id: 8, pentester_id: 5, finding_code: "P42-L-001", custom_title: "Missing Security Headers",
    severity: "Low", status: "open", endpoint: "GET /", description: "Header keamanan tidak dikirim.", recommendation: "Tambahkan HSTS." },
  { vulna_id: 2, project_id: 42, asset_id: 8, pentester_id: 5, finding_code: "P42-C-001", custom_title: "SQL Injection",
    severity: "Critical", status: "closed_with_note", status_note: "Diterima klien", endpoint: "POST /login", cvss_base_score: 9.8,
    description: "Input masuk ke query." },
];

type Data = { findings?: object[]; assets?: ProjectDetail["assets"] };

function mount(role: BuiltInRole = "pentester", status = "Assessment", data: Data = {}) {
  useSession.setState({ user: sessionUserFor(role, 5) });
  const project: ProjectDetail = {
    project_id: 42, project_name: "Portal pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    status: { status_process_id: 1, status_name: status },
    assets: data.assets ?? [{ assets_id: 8, asset_name: "Portal", asset_type: "web", mandays: 10, project_id: 42 }],
    mandays: [{ mandays_id: 1, asset_id: 8, pentester_id: 5, allocated_mandays: 10 }], resources: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 42], data.findings ?? findings);
  client.setQueryData(["catalog", "approved"], []);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup() };
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

const noDialog = () => expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

describe("daftar Findings dengan modal per temuan", () => {
  it("menampilkan temuan sebagai daftar di halaman tanpa modal, yang paling parah di atas", () => {
    mount();
    noDialog();
    const list = screen.getByRole("region", { name: "Findings" });
    expect(within(list).getByRole("heading", { name: "Findings (2)" })).toBeInTheDocument();
    for (const head of ["Code", "Finding", "Asset", "Severity", "CVSS", "Status"]) {
      expect(within(list).getByRole("columnheader", { name: new RegExp(head) })).toBeInTheDocument();
    }
    expect(rows().map((r) => within(r).getAllByRole("cell")[0]!.textContent)).toEqual(["P42-C-001", "P42-L-001"]);
    // Deskripsi panjang tidak ikut di daftar.
    expect(screen.queryByText("Input masuk ke query.")).not.toBeInTheDocument();
  });

  it("bisa dicari lewat kode, judul, asset, atau endpoint", async () => {
    const { user } = mount();
    await user.type(screen.getByRole("searchbox", { name: "Search findings" }), "login");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("SQL Injection");

    await user.clear(screen.getByRole("searchbox", { name: "Search findings" }));
    await user.type(screen.getByRole("searchbox", { name: "Search findings" }), "tidak ada");
    expect(screen.getByText("No matching findings.")).toBeInTheDocument();
  });

  // Dua asset beda jenis; "android" adalah nilai lama yang dibaca sebagai mobile.
  const twoAssets: Data = {
    assets: [
      { assets_id: 8, asset_name: "Portal", asset_type: "web", mandays: 5, project_id: 42 },
      { assets_id: 9, asset_name: "Aplikasi Kasir", asset_type: "android", mandays: 5, project_id: 42 },
    ],
    findings: [...findings, { vulna_id: 3, project_id: 42, asset_id: 9, pentester_id: 5, finding_code: "P42-H-001", custom_title: "Insecure Storage",
      severity: "High", status: "open", description: "x" }],
  };
  const titles = () => rows().map((r) => within(r).getAllByRole("cell")[0]!.textContent);

  it("bisa disaring per asset", async () => {
    const { user } = mount("pentester", "Assessment", twoAssets);
    await user.click(screen.getByRole("button", { name: "Filter Asset" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: /Aplikasi Kasir/ }));
    expect(titles()).toEqual(["P42-H-001"]);

    await user.click(screen.getByRole("menuitem", { name: "Clear selection" }));
    expect(rows()).toHaveLength(3);
  });

  it("bisa disaring per jenis asset, hanya jenis yang ada di proyek yang ditawarkan", async () => {
    const { user } = mount("pentester", "Assessment", twoAssets);
    await user.click(screen.getByRole("button", { name: "Filter Asset type" }));
    expect(screen.getAllByRole("menuitemcheckbox").map((o) => o.textContent)).toEqual(["Web App2", "Mobile App1"]);

    await user.click(screen.getByRole("menuitemcheckbox", { name: /Web App/ }));
    expect(titles()).toEqual(["P42-C-001", "P42-L-001"]);
  });

  it("klik baris membuka detail di modal; menutupnya kembali ke daftar", async () => {
    const { user } = mount();
    await user.click(screen.getByText("SQL Injection"));

    const dialog = screen.getByRole("dialog", { name: "SQL Injection" });
    expect(within(dialog).getByRole("tab", { name: "Overview" })).toBeInTheDocument();
    expect(within(dialog).getByText("Diterima klien")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "All findings" })).not.toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(noDialog);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  // Pilihan status langsung tersimpan saat diganti: tombol panah tidak boleh mengenainya tanpa sengaja.
  it("membuka detail tidak menaruh fokus di pilihan status", async () => {
    const { user } = mount();
    await user.click(screen.getByText("SQL Injection"));
    const dialog = screen.getByRole("dialog", { name: "SQL Injection" });
    expect(within(dialog).getByRole("combobox")).not.toHaveFocus();
    expect(dialog).toHaveFocus();
  });

  it("edit dari detail mundur ke detail, lewat tombol maupun Escape", async () => {
    const { user } = mount();
    await user.click(screen.getByText("SQL Injection"));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog", { name: "Edit finding" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to details" }));
    expect(screen.getByRole("dialog", { name: "SQL Injection" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "SQL Injection" })).toBeInTheDocument();
  });

  it("edit dan catatan dari menu baris langsung di modal, dan Cancel kembali ke daftar", async () => {
    mount();
    await pickRowAction("SQL Injection", "Edit");
    const edit = screen.getByRole("dialog", { name: "Edit finding" });
    expect(within(edit).getByRole("combobox", { name: /^(Vulnerability Name|Finding title)$/ })).toBeInTheDocument();
    expect(within(edit).queryByRole("button", { name: "Back to details" })).not.toBeInTheDocument();
    await userEvent.click(within(edit).getByRole("button", { name: "Cancel" }));
    await waitFor(noDialog);

    await pickRowAction("SQL Injection", "Edit note");
    expect(screen.getByRole("dialog", { name: "Reason for closing" })).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Diterima klien");
  });

  it("ukuran modal tetap: detail, tab, dan form edit tidak membuat kotaknya loncat", async () => {
    const { user } = mount();
    await user.click(screen.getByText("SQL Injection"));
    const box = () => screen.getByRole("dialog").className;
    const detail = box();
    expect(detail).toContain("h-[min(42rem,90dvh)]");
    // Yang menggulung isi tabnya, bukan kotaknya.
    expect(screen.getByRole("tabpanel")).toHaveClass("overflow-y-auto");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(box()).toBe(detail);
  });

  it("aksi mengikuti hak: Tech Lead di tahap Done hanya melihat dan menyunting", async () => {
    mount("tech_lead", "Done");
    expect(await rowActionLabels("SQL Injection")).toEqual(["Details", "Edit"]);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
