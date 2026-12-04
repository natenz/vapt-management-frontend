import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import { useSession } from "@/entities/session";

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

async function mount(role: "pentester" | "tech_lead", url = "/catalog") {
  useSession.setState({
    token: "tok",
    user: {
      sys_user_id: role === "pentester" ? 4 : 2,
      username: role === "pentester" ? "pentester.budi" : "techlead",
      email: "u@test",
      role_id: role === "pentester" ? 4 : 2,
      role: { role_id: role === "pentester" ? 4 : 2, role_name: role },
    },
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

describe("Submenu Catalog", () => {
  it("membuka Disetujui secara default dan hanya menampilkan tabel tab aktif", async () => {
    const u = userEvent.setup();
    await mount("pentester");
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    const approvedTab = screen.getByRole("tab", { name: /Disetujui/ });
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      approvedTab.getAttribute("aria-controls"),
    );
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      approvedTab.id,
    );
    expect(screen.getByRole("tab", { name: /Disetujui/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByText("SSRF Internal")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Ajukan ke catalog/ }),
    ).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Menunggu ACC/ }));
    expect(screen.getByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.queryByText("SQL Injection")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "ACC" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tolak" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("URL")).toHaveTextContent("status=pending");
    await u.click(screen.getByRole("button", { name: "Kembali" }));
    expect(screen.getByText("SQL Injection")).toBeInTheDocument();
  });

  it("membuka tautan pending dari dashboard dan mempertahankan aksi ACC", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?status=pending");
    expect(await screen.findByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Menunggu ACC/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Budi Santoso")).toBeInTheDocument();
    await u.click(within(panel).getByRole("button", { name: "ACC" }));
    await waitFor(() =>
      expect(api.reviewCatalog).toHaveBeenCalledWith(2, "approved"),
    );
  });

  it("mempertahankan pencarian dan ukuran halaman saat berpindah tab", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?per=10");
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    await u.type(
      screen.getByRole("searchbox", { name: "Cari vulnerability" }),
      "nonexistent",
    );
    expect(
      screen.getByText("Tidak ada vulnerability yang cocok"),
    ).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Menunggu ACC/ }));
    expect(
      screen.getByText("Tidak ada pengajuan yang cocok"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Tidak ada vulnerability yang cocok"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("nonexistent");
    expect(screen.getByLabelText("URL")).toHaveTextContent("per=10");
    expect(screen.getByLabelText("URL")).toHaveTextContent("q=nonexistent");
    await u.click(
      within(screen.getByRole("search")).getByRole("button", {
        name: "Reset filter",
      }),
    );
    expect(screen.getByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Menunggu ACC/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("memakai severity untuk tab aktif dan mempertahankannya saat pindah tab", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?severity=High");
    expect(
      await screen.findByText("Tidak ada vulnerability yang cocok"),
    ).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Menunggu ACC/ }));
    expect(screen.getByText("SSRF Internal")).toBeInTheDocument();
    expect(screen.getByLabelText("URL")).toHaveTextContent("severity=High");
  });

  it("status tidak dikenal kembali ke Disetujui dan keyboard dapat mengganti tab", async () => {
    const u = userEvent.setup();
    await mount("tech_lead", "/catalog?status=unknown");
    expect(await screen.findByText("SQL Injection")).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: /Disetujui/ }));
    await u.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Menunggu ACC/ })).toHaveFocus();
    expect(await screen.findByText("SSRF Internal")).toBeInTheDocument();
  });

  it("tab pending tetap tersedia ketika tidak ada pengajuan", async () => {
    api.listCatalog.mockImplementation(async (q: { status?: string }) =>
      q.status === "pending" ? [] : [approvedItem],
    );
    await mount("tech_lead", "/catalog?status=pending");
    expect(
      await screen.findByText("Tidak ada pengajuan menunggu ACC"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /Menunggu ACC.*0/ }),
    ).toBeInTheDocument();
  });
});
