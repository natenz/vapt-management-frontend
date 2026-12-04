import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

const api = vi.hoisted(() => ({ listCatalog: vi.fn(), createCatalog: vi.fn(), reviewCatalog: vi.fn(), getNvdStatus: vi.fn() }));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"; // 8.1 High
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

const withVector: CatalogVulna = {
  vulna_id: 1, title: "Broken Access Control", severity: "High", status: "approved",
  cvss_score: 8.1, cvss_version: "3.1", cvss_vector: V31, cvss_rating: "High",
};
const manualOnly: CatalogVulna = { vulna_id: 2, title: "Weak Password Policy", severity: "Medium", status: "approved", cvss_score: 5.3, cvss_rating: "Medium" };
const noCvss: CatalogVulna = { vulna_id: 3, title: "Verbose Error", severity: "Low", status: "approved" };

async function mount(role: "tech_lead" | "pentester" = "tech_lead") {
  useSession.setState({
    token: "tok",
    user: { sys_user_id: 2, username: "u", email: "u@test", role_id: 2, role: { role_id: 2, role_name: role } },
  });
  const { CatalogPage } = await import("./catalog-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/catalog"]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "approved" || q.status === undefined ? [withVector, manualOnly, noCvss] : []));
  api.createCatalog.mockResolvedValue(withVector);
  api.getNvdStatus.mockResolvedValue({ enabled: false });
});
afterEach(cleanup);

async function openDialog(role: "tech_lead" | "pentester" = "tech_lead") {
  await mount(role);
  await screen.findByText("Broken Access Control");
  await userEvent.click(screen.getByRole("button", { name: role === "tech_lead" ? "Add to catalog" : "Propose to catalog" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "XSS tersimpan" } });
  fireEvent.change(within(dialog).getByLabelText("Severity"), { target: { value: "High" } });
  return dialog;
}
const submit = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: /^(Save|Send submission)$/ }));
const sent = () => api.createCatalog.mock.calls.at(-1)![0] as Record<string, unknown>;

describe("katalog: form tambah dengan CVSS", () => {
  it("vector v3.x dikirim kanonik tanpa skor (BE yang menghitung)", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("CVSS"), { target: { value: ` ${V31}\n` } });
    expect(within(dialog).getByText(/Score 8\.1 · High/)).toBeInTheDocument();
    submit(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(sent()).toMatchObject({ title: "XSS tersimpan", severity: "High", cvss_vector: V31 });
    expect(sent()).not.toHaveProperty("cvss_score");
    expect(sent()).not.toHaveProperty("cvss_base_score");
  });

  it("skor manual dikirim sebagai cvss_score (angka), bukan cvss_base_score", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("CVSS score"), { target: { value: "5,5" } });
    submit(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(sent()).toMatchObject({ cvss_score: 5.5 });
    expect(sent()).not.toHaveProperty("cvss_vector");
    expect(sent()).not.toHaveProperty("cvss_base_score");
  });

  it("tanpa CVSS tidak ada kunci CVSS yang dikirim", async () => {
    const dialog = await openDialog();
    submit(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    for (const key of ["cvss_vector", "cvss_score", "cvss_base_score"]) expect(sent()).not.toHaveProperty(key);
  });

  it("vector v4.0 wajib skor, lalu keduanya dikirim", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("CVSS"), { target: { value: V40 } });
    submit(dialog);
    expect(await within(dialog).findByText(/Enter the CVSS v4\.0 score from its source/)).toBeInTheDocument();
    expect(api.createCatalog).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("CVSS score"), { target: { value: "5.1" } });
    submit(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(sent()).toMatchObject({ cvss_vector: V40, cvss_score: 5.1 });
  });

  it("vector rusak menahan penyimpanan", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("CVSS"), { target: { value: "CVSS:3.1/AV:N" } });
    submit(dialog);
    expect(await within(dialog).findByText(/Missing base metrics: AC/)).toBeInTheDocument();
    expect(api.createCatalog).not.toHaveBeenCalled();
  });

  it("pengajuan pentester memakai input yang sama", async () => {
    const dialog = await openDialog("pentester");
    fireEvent.change(within(dialog).getByLabelText("CVSS"), { target: { value: V31 } });
    submit(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalledWith(expect.objectContaining({ cvss_vector: V31 })));
  });

  it("kalkulator tersedia di dialog katalog", async () => {
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Calculator" }));
    expect(within(dialog).getByRole("group", { name: "CVSS 3.1 Calculator" })).toBeInTheDocument();
  });
});

describe("katalog: tabel menampilkan skor dan rating", () => {
  it("menampilkan skor beserta rating, dan tanda hubung bila belum ada CVSS", async () => {
    await mount();
    const row = (title: string) => screen.getByText(title).closest("tr") as HTMLElement;
    await screen.findByText("Broken Access Control");
    expect(within(row("Broken Access Control")).getByText("8.1 · High")).toBeInTheDocument();
    expect(within(row("Weak Password Policy")).getByText("5.3 · Medium")).toBeInTheDocument();
    expect(within(row("Verbose Error")).getByText("-")).toBeInTheDocument();
  });
});
