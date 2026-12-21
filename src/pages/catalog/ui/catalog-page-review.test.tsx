import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { CatalogPage } from "./catalog-page";

const api = vi.hoisted(() => ({ listCatalog: vi.fn(), reviewCatalog: vi.fn(), getNvdStatus: vi.fn() }));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const submission = (vulna_id: number, title: string): CatalogVulna => ({
  vulna_id, title, severity: "Critical", status: "pending", cwe: "CWE-89", cvss_score: 9.3,
  remediation_recommendation: "Upgrade.", cve_id: "CVE-2026-136706",
  creator: { sys_user_id: 4, username: "pentester.budi", email: "budi@test", role_id: 4, profile: { user_id: 4, full_name: "Budi Santoso" } },
});
let waiting = [submission(1, "SQL Injection DIGIT"), submission(2, "SQL Injection Moodle")];

beforeEach(() => {
  waiting = [submission(1, "SQL Injection DIGIT"), submission(2, "SQL Injection Moodle")];
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "pending" ? waiting : []));
  api.getNvdStatus.mockResolvedValue({ enabled: false });
  api.reviewCatalog.mockReset().mockImplementation(async (id: number) => {
    waiting = waiting.filter((w) => w.vulna_id !== id);
    return {};
  });
});
afterEach(cleanup);

async function mount(role: BuiltInRole) {
  useSession.setState({ token: "tok", user: sessionUserFor(role, 2) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/catalog?status=pending"]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("SQL Injection DIGIT");
}

describe("katalog: menunggu persetujuan", () => {
  it("kolomnya ringkas supaya tombol persetujuan tidak tergeser; rincian lain ada di popup baris", async () => {
    await mount("tech_lead");
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Vulnerability", "Severity", "Submitted by", "Actions"]);
    const row = screen.getByText("SQL Injection DIGIT").closest("tr")!;
    expect(within(row).getByText("CWE-89 · CVE-2026-136706")).toBeInTheDocument();
    expect(within(row).getByText("9.3")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Approve" })).toBeInTheDocument();
  });

  it("Approve all menyetujui semua yang tampil, sesudah dikonfirmasi", async () => {
    await mount("tech_lead");
    fireEvent.click(screen.getByRole("button", { name: "Approve all (2)" }));
    const confirm = await screen.findByRole("dialog", { name: "Approve all submissions?" });
    expect(confirm).toHaveTextContent("2 submissions will be added to the catalog.");
    expect(api.reviewCatalog).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Approve all" }));
    await waitFor(() => expect(api.reviewCatalog.mock.calls).toEqual([[1, "approved"], [2, "approved"]]));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("yang gagal dilaporkan, sisanya tidak diteruskan", async () => {
    api.reviewCatalog.mockRejectedValue(new Error("The server is busy."));
    await mount("tech_lead");
    fireEvent.click(screen.getByRole("button", { name: "Approve all (2)" }));
    const confirm = await screen.findByRole("dialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Approve all" }));
    expect(await within(confirm).findByText("0 of 2 approved, then it failed: The server is busy.")).toBeInTheDocument();
    expect(api.reviewCatalog).toHaveBeenCalledTimes(1);
  });

  it("tanpa hak approve tidak ada tombolnya", async () => {
    await mount("pentester");
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  });
});
