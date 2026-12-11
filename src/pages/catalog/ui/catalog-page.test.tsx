import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import { useSession } from "@/entities/session";
import type { PermissionAction } from "@/shared/lib/permissions";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { withoutRights } from "@/shared/testing/without-rights";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  Element.prototype.scrollIntoView ??= () => {};
});

const api = vi.hoisted(() => ({
  listCatalog: vi.fn(),
  createCatalog: vi.fn(),
  reviewCatalog: vi.fn(),
  getNvdStatus: vi.fn(),
}));
vi.mock("@/entities/catalog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/entities/catalog")>();
  return { ...actual, ...api };
});

const approvedItem: CatalogVulna = {
  vulna_id: 1,
  title: "SQL Injection",
  severity: "Critical",
  cvss_score: 9.8,
  remediation_recommendation: "Gunakan parameterized query",
  status: "approved",
};
const pendingItem: CatalogVulna = {
  vulna_id: 2,
  title: "SSRF Internal",
  severity: "High",
  cvss_score: 8.2,
  remediation_recommendation: "Validasi allowlist URL",
  status: "pending",
  created_by: 4,
  creator: {
    sys_user_id: 4,
    username: "pentester.budi",
    email: "budi@test",
    role_id: 4,
    profile: { user_id: 4, full_name: "Budi Santoso" },
  },
};

function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="URL">{location.search}</output>
      <button onClick={() => navigate(-1)}>Kembali</button>
    </>
  );
}

async function mount(role: "pentester" | "tech_lead", url = "/catalog", off: PermissionAction[] = []) {
  useSession.setState({
    token: "tok",
    user: withoutRights(sessionUserFor(role as BuiltInRole, role === "pentester" ? 4 : 2), "catalog", ...off),
  });
  const { CatalogPage } = await import("./catalog-page");
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
        <NavigationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => {
    if (q.status === "pending") return [pendingItem];
    if (q.status === "rejected") return [];
    return [approvedItem];
  });
  api.createCatalog.mockResolvedValue(pendingItem);
  api.getNvdStatus.mockResolvedValue({ enabled: false });
  api.reviewCatalog.mockResolvedValue({ ...pendingItem, status: "approved" });
});

describe("Tombol catalog ikut hak akses", () => {
  it("Edit, Delete, dan Import CSV mengikuti hak update dan delete, bukan approve", async () => {
    await mount("tech_lead", "/catalog", ["can_update", "can_delete"]);
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Import CSV/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete / })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add to catalog/ })).toBeInTheDocument();
  });

  it("tanpa hak create tidak ada tombol tambah, tombol lain tetap", async () => {
    await mount("tech_lead", "/catalog", ["can_create"]);
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add to catalog|Propose to catalog/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Import CSV/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete SQL Injection" })).toBeInTheDocument();
  });
});

describe("Submenu Catalog", () => {
  it("membuka Disetujui secara default dan hanya menampilkan tabel tab aktif", async () => {
    const u = userEvent.setup();
    await mount("pentester");
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    const approvedTab = screen.getByRole("tab", { name: /Approved/ });
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      approvedTab.getAttribute("aria-controls"),
    );
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      approvedTab.id,
    );
    expect(screen.getByRole("tab", { name: /Approved/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByText("SSRF Internal")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Propose to catalog/ }),
    ).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Pending approval/ }));
    expect(screen.getByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.queryByText("SQL Injection")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Approve" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reject" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("URL")).toHaveTextContent("status=pending");
    await u.click(screen.getByRole("button", { name: "Kembali" }));
    expect(screen.getByText("SQL Injection")).toBeInTheDocument();
  });

  it("membuka tautan pending dari dashboard dan mempertahankan aksi ACC", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?status=pending");
    expect(await screen.findByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Pending approval/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Budi Santoso")).toBeInTheDocument();
    await u.click(within(panel).getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(api.reviewCatalog).toHaveBeenCalledWith(2, "approved"),
    );
  });

  it("mempertahankan pencarian dan ukuran halaman saat berpindah tab", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?per=10");
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    await u.type(
      screen.getByRole("searchbox", { name: "Search vulnerability" }),
      "nonexistent",
    );
    expect(
      screen.getByText("No matching vulnerabilities"),
    ).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Pending approval/ }));
    expect(
      screen.getByText("No matching submissions"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("No matching vulnerabilities"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("nonexistent");
    expect(screen.getByLabelText("URL")).toHaveTextContent("per=10");
    expect(screen.getByLabelText("URL")).toHaveTextContent("q=nonexistent");
    await u.click(
      within(screen.getByRole("search")).getByRole("button", {
        name: "Reset filters",
      }),
    );
    expect(screen.getByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Pending approval/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("memakai severity untuk tab aktif dan mempertahankannya saat pindah tab", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?severity=High");
    expect(
      await screen.findByText("No matching vulnerabilities"),
    ).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Pending approval/ }));
    expect(screen.getByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.getByLabelText("URL")).toHaveTextContent("severity=High");
  });

  it("status tidak dikenal kembali ke Disetujui dan keyboard dapat mengganti tab", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?status=unknown");
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Approved/ }));
    await u.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Pending approval/ })).toHaveFocus();
    expect(await screen.findByText("SSRF Internal")).toBeInTheDocument();
  });

  it("tab pending tetap tersedia ketika tidak ada pengajuan", async () => {
    api.listCatalog.mockImplementation(async (q: { status?: string }) =>
      q.status === "pending" ? [] : [approvedItem],
    );
    await mount("tech_lead", "/catalog?status=pending");
    expect(
      await screen.findByText("No submissions pending approval"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /Pending approval.*0/ }),
    ).toBeInTheDocument();
  });
});
