import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { pickRowAction, rowActionLabels } from "@/shared/testing/row-actions";
import { FindingsModal } from "./findings-modal";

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

function mount(role: BuiltInRole = "pentester", status = "Assessment") {
  useSession.setState({ user: sessionUserFor(role, 5) });
  const project: ProjectDetail = {
    project_id: 42, project_name: "Portal pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    status: { status_process_id: 1, status_name: status },
    assets: [{ assets_id: 8, asset_name: "Portal", asset_type: "web", mandays: 10, project_id: 42 }],
    mandays: [{ mandays_id: 1, asset_id: 8, pentester_id: 5, allocated_mandays: 10 }], resources: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 42], findings);
  client.setQueryData(["catalog", "approved"], []);
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsModal project={project} onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("modal Findings", () => {
  it("menampilkan temuan sebagai daftar, yang paling parah di atas", () => {
    mount();
    const dialog = screen.getByRole("dialog", { name: "Findings (2)" });
    for (const head of ["Code", "Finding", "Asset", "Severity", "CVSS", "Status"]) {
      expect(within(dialog).getByRole("columnheader", { name: new RegExp(head) })).toBeInTheDocument();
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

  it("klik baris membuka detail di modal yang sama, lalu bisa kembali ke daftar", async () => {
    const { user } = mount();
    await user.click(screen.getByText("SQL Injection"));

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "SQL Injection" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByText("Diterima klien")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All findings" }));
    expect(screen.getByRole("dialog", { name: "Findings (2)" })).toBeInTheDocument();
  });

  it("Escape mundur satu langkah dulu, baru menutup", async () => {
    const { user, onClose } = mount();
    await user.click(screen.getByText("SQL Injection"));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Findings (2)" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("menu baris membuka edit dan catatan di modal yang sama", async () => {
    mount();
    await pickRowAction("SQL Injection", "Edit");
    expect(screen.getByRole("dialog", { name: "Edit finding" })).toBeInTheDocument();
    expect(screen.getByLabelText("Category")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "All findings" }));
    await pickRowAction("SQL Injection", "Edit note");
    expect(screen.getByRole("dialog", { name: "Reason for closing" })).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Diterima klien");
  });

  it("ukuran modal tetap: berpindah tampilan dan tab tidak membuat kotaknya loncat", async () => {
    const { user } = mount();
    const box = () => screen.getByRole("dialog").className;
    const list = box();
    expect(list).toContain("h-[min(42rem,90dvh)]");

    await user.click(screen.getByText("SQL Injection"));
    expect(box()).toBe(list);
    // Yang menggulung isi tabnya, bukan kotaknya.
    expect(screen.getByRole("tabpanel")).toHaveClass("overflow-y-auto");
  });

  it("aksi mengikuti hak: Tech Lead di tahap Done hanya melihat dan menyunting", async () => {
    mount("tech_lead", "Done");
    expect(await rowActionLabels("SQL Injection")).toEqual(["Details", "Edit"]);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
