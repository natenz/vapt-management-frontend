import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogVulna, NvdResult } from "@/entities/catalog";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { fillRichText, richTextOf } from "@/shared/testing/rich-text";
import { pickRowAction, rowActionLabels } from "@/shared/testing/row-actions";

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
  updateCatalog: vi.fn(),
  reviewCatalog: vi.fn(),
  getNvdStatus: vi.fn(),
  lookupCve: vi.fn(),
}));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N"; // 5.4 Medium
const CNA = "CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:U/C:N/I:L/A:N"; // 3.5 Low
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

const fromNvd: CatalogVulna = {
  vulna_id: 1, title: "XSS di Add Menu", severity: "Medium", status: "approved",
  cvss_score: 5.4, cvss_version: "3.1", cvss_vector: V31, cvss_rating: "Medium",
  cve_id: "CVE-2025-5628", cvss_source: "nvd@nist.gov", nvd_fetched_at: "2026-12-04T03:00:00Z",
};
const manual: CatalogVulna = { vulna_id: 2, title: "SQL Injection", severity: "High", status: "approved", cvss_score: 8.1, cvss_rating: "High" };
const bare: CatalogVulna = { vulna_id: 3, title: "Verbose Error", severity: "Low", status: "approved" };

type Role = "tech_lead" | "super_admin" | "pentester" | "technical_writer";

async function mount(role: Role = "tech_lead") {
  useSession.setState({
    token: "tok",
    user: sessionUserFor(role as BuiltInRole, 2),
  });
  const { CatalogPage } = await import("./catalog-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/catalog"]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("XSS di Add Menu");
}

const row = (title: string) => screen.getByText(title).closest("tr") as HTMLElement;

// Daftar CVE dibaca picker lewat modul di dalam entities/catalog, jadi ditiru di tingkat fetch.
const cveList = [
  { id: 1, cve_id: "CVE-2025-5628", severity: "Medium", cvss_score: 5.4, cwes: [79], description: "XSS" },
  { id: 2, cve_id: "CVE-2021-44228", severity: "Critical", cvss_score: 10, cwes: [502], description: "Log4j" },
];

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string) => {
    const path = new URL(String(input)).pathname.replace(/^\/api\/v1/, "");
    const data = path === "/cves" ? cveList : path === "/cwes" ? [] : undefined;
    return new Response(JSON.stringify({ success: data !== undefined, message: "ok", data }), { status: data === undefined ? 404 : 200, headers: { "Content-Type": "application/json" } });
  }));
  Object.values(api).forEach((f) => f.mockReset());
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "approved" ? [fromNvd, manual, bare] : []));
  api.getNvdStatus.mockResolvedValue({ enabled: true });
  api.createCatalog.mockResolvedValue(fromNvd);
  api.updateCatalog.mockResolvedValue(fromNvd);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("katalog: tabel menampilkan CVE dan asal CVSS", () => {
  it("menulis CVE di kolomnya dan sumber di bawah skor", async () => {
    await mount();
    expect(within(row("XSS di Add Menu")).getByText("CVE-2025-5628")).toBeInTheDocument();
    expect(within(row("XSS di Add Menu")).getByText("5.4 · Medium")).toBeInTheDocument();
    expect(within(row("XSS di Add Menu")).getByText("NVD, 4 Dec 2026")).toBeInTheDocument();
    expect(within(row("SQL Injection")).getByText("No CVE")).toBeInTheDocument();
    expect(within(row("SQL Injection")).getByText("Manual")).toBeInTheDocument();
    expect(within(row("Verbose Error")).getByText("-")).toBeInTheDocument();
    expect(within(row("Verbose Error")).queryByText("Manual")).not.toBeInTheDocument();
  });

  it.each(["tech_lead"] as const)("%s mendapat tombol Edit per baris", async (role) => {
    await mount(role);
    expect(await rowActionLabels("SQL Injection")).toContain("Edit");
  });

  it.each(["pentester", "technical_writer"] as const)("%s tidak bisa mengedit entri", async (role) => {
    await mount(role);
    expect(screen.queryByRole("button", { name: /^Actions for / })).not.toBeInTheDocument();
  });
});

const option = (version: string, vector: string, score: number, severity: string, source: string) => ({ version, vector, score, severity, source, type: "Secondary" });
const answer: NvdResult = {
  cve_id: "CVE-2025-5628", description: "A cross site scripting vulnerability.", cwes: ["CWE-79", "CWE-94"],
  fetched_at: "2026-12-04T03:00:00Z", from_cache: false, stale: false,
  options: [option("3.1", V31, 5.4, "Medium", "nvd@nist.gov"), option("3.1", CNA, 3.5, "Low", "cna@vuldb.com"), option("4.0", V40, 5.1, "Medium", "cna@vuldb.com")],
};

const field = (dialog: HTMLElement, label: string) => within(dialog).getByLabelText(label) as HTMLInputElement;
const type = (dialog: HTMLElement, label: string, value: string) => fireEvent.change(field(dialog, label), { target: { value } });
const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: /^(Save|Send submission)$/ }));
const created = () => api.createCatalog.mock.calls.at(-1)![0] as Record<string, unknown>;
const updated = () => api.updateCatalog.mock.calls.at(-1)! as [number, Record<string, unknown>];
const fetchButton = (dialog: HTMLElement) => within(dialog).findByRole("button", { name: "Fetch from NVD" });
const radios = (dialog: HTMLElement) => within(dialog).getAllByRole("radio") as HTMLInputElement[];

async function openAdd(role: Role = "tech_lead") {
  await mount(role);
  await userEvent.click(screen.getByRole("button", { name: role === "pentester" ? "Propose to catalog" : "Add to catalog" }));
  return screen.getByRole("dialog");
}

async function openEdit(title: string) {
  await pickRowAction(title, "Edit");
  return screen.getByRole("dialog");
}

const LOG4J = "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H";
const log4jAnswer: NvdResult = { ...answer, cve_id: "CVE-2021-44228", description: "Log4j JNDI.", cwes: ["CWE-502"], options: [option("3.1", LOG4J, 10, "Critical", "nvd@nist.gov")] };
const answers = async (id: string) => (id === "CVE-2021-44228" ? log4jAnswer : answer);

async function pickCve(dialog: HTMLElement, cve = "CVE-2025-5628") {
  fireEvent.click(field(dialog, "CVE (optional)"));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(cve) }));
}
const selected = (dialog: HTMLElement) => within(dialog).queryByRole("list", { name: "Selected CVE" });

async function fetchCve(dialog: HTMLElement) {
  await pickCve(dialog);
  await within(dialog).findByText("3 assessments found. Pick one.");
}

describe("katalog: mengambil CVSS dari NVD", () => {
  // Kurung kurawal wajib: fungsi yang dikembalikan beforeEach dipanggil Vitest sebagai pembersih.
  beforeEach(() => {
    api.lookupCve.mockImplementation(answers);
  });

  it("hanya ada satu isian CVE", async () => {
    const dialog = await openAdd();
    expect(field(dialog, "CVE (optional)")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("CVE ID (optional)")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Related CVE (optional)")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Fetch from NVD" })).not.toBeInTheDocument();
  });

  it("memilih CVE mengisi CVSS, severity, dan CWE yang masih kosong, lalu menyimpan kaitannya", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    await fetchCve(dialog);
    expect(api.lookupCve).toHaveBeenCalledWith("CVE-2025-5628");
    expect(radios(dialog)).toHaveLength(3);
    expect(radios(dialog)[0]).toBeChecked();
    expect(field(dialog, "CVSS").value).toBe(V31);
    expect(within(dialog).getByText("From NVD, fetched 4 Dec 2026")).toBeInTheDocument();
    expect(field(dialog, "Severity").value).toBe("Medium");
    expect(field(dialog, "CWE ID (optional)").value).toBe("CWE-79");
    expect(within(dialog).getByText("Filled from CVE-2025-5628 because it was empty.")).toBeInTheDocument();
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(created()).toMatchObject({ cve_id: "CVE-2025-5628", cve_ids: ["CVE-2025-5628"], cvss_source: "nvd@nist.gov", cvss_vector: V31, severity: "Medium", cwe: "CWE-79" });
    expect(created()).not.toHaveProperty("cvss_score");
  });

  it("pilihan v4.0 cukup vector-nya, skornya dihitung", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    type(dialog, "Severity", "Medium");
    await fetchCve(dialog);
    await userEvent.click(radios(dialog)[2]!);
    expect(within(dialog).getByText(/Score 5\.1 · Medium/)).toBeInTheDocument();
    expect(within(dialog).getByText("From vuldb.com, fetched 4 Dec 2026")).toBeInTheDocument();
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(created()).toMatchObject({ cvss_vector: V40, cvss_source: "cna@vuldb.com" });
    expect(created()).not.toHaveProperty("cvss_score");
  });

  it("vector yang diubah jadi manual, dan sumbernya kembali bila dikembalikan", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    type(dialog, "Severity", "Medium");
    await fetchCve(dialog);
    type(dialog, "CVSS", V31.replace("C:L", "C:H"));
    expect(within(dialog).getByText("Manual (differs from NVD)")).toBeInTheDocument();
    expect(radios(dialog).filter((r) => r.checked)).toHaveLength(0);
    type(dialog, "CVSS", V31);
    expect(within(dialog).getByText("From NVD, fetched 4 Dec 2026")).toBeInTheDocument();
    type(dialog, "CVSS", V31.replace("C:L", "C:H"));
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(created()).not.toHaveProperty("cvss_source");
  });

  it("isian yang sudah ada tidak ditimpa saat CVE dipilih", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    type(dialog, "CVSS", CNA.replace("A:N", "A:L"));
    type(dialog, "Severity", "High");
    type(dialog, "CWE ID (optional)", "CWE-80");
    await fetchCve(dialog);
    expect(field(dialog, "CVSS").value).toBe(CNA.replace("A:N", "A:L"));
    expect(field(dialog, "Severity").value).toBe("High");
    expect(field(dialog, "CWE ID (optional)").value).toBe("CWE-80");
    expect(radios(dialog).filter((r) => r.checked)).toHaveLength(0);
  });

  it("dengan dua CVE, yang pertama jadi sumber skor dan bisa dipindah", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    await fetchCve(dialog);
    await pickCve(dialog, "CVE-2021-44228");
    expect(within(selected(dialog)!).getByText("Score source")).toBeInTheDocument();
    expect(field(dialog, "CVSS").value).toBe(V31);
    await userEvent.click(within(dialog).getByRole("button", { name: "Use score of CVE-2021-44228" }));
    await waitFor(() => expect(field(dialog, "CVSS").value).toBe(LOG4J));
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(created()).toMatchObject({ cve_id: "CVE-2021-44228", cve_ids: ["CVE-2025-5628", "CVE-2021-44228"], cvss_vector: LOG4J, cvss_source: "nvd@nist.gov" });
  });

  it("membuang CVE sumber memindahkan sumber ke berikutnya, dan membuang semua mengosongkannya", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    await fetchCve(dialog);
    await pickCve(dialog, "CVE-2021-44228");
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove CVE-2025-5628" }));
    await waitFor(() => expect(field(dialog, "CVSS").value).toBe(LOG4J));
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove CVE-2021-44228" }));
    expect(within(dialog).queryAllByRole("radio")).toHaveLength(0);
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(created()).toMatchObject({ cvss_vector: LOG4J });
    expect(created()).not.toHaveProperty("cve_id");
    expect(created()).not.toHaveProperty("cvss_source");
  });

  it("pesan gagal dari BE ditampilkan apa adanya", async () => {
    api.lookupCve.mockRejectedValue(new Error("CVE not found in NVD."));
    const dialog = await openAdd();
    await pickCve(dialog);
    expect(await within(dialog).findByText("CVE not found in NVD.")).toBeInTheDocument();
    expect(field(dialog, "CVSS").value).toBe("");
    // Bisa dicoba lagi tanpa membuang CVE-nya.
    api.lookupCve.mockImplementation(answers);
    await userEvent.click(await fetchButton(dialog));
    await waitFor(() => expect(field(dialog, "CVSS").value).toBe(V31));
  });

  it("salinan lama diberi peringatan bertanggal", async () => {
    api.lookupCve.mockResolvedValue({ ...answer, from_cache: true, stale: true, fetched_at: "2026-11-20T03:00:00Z" });
    const dialog = await openAdd();
    await fetchCve(dialog);
    expect(within(dialog).getByText("NVD cannot be reached. Showing the copy from 20 Nov 2026.")).toBeInTheDocument();
  });

  it("CVE tanpa penilaian tidak mengubah CVSS", async () => {
    api.lookupCve.mockResolvedValue({ ...answer, options: [] });
    const dialog = await openAdd();
    type(dialog, "CVSS", CNA);
    await pickCve(dialog);
    expect(await within(dialog).findByText("NVD has not scored this CVE yet.")).toBeInTheDocument();
    expect(field(dialog, "CVSS").value).toBe(CNA);
  });

  it("deskripsi NVD hanya disalin lewat tombol, tanpa menimpa atau menggandakan", async () => {
    const dialog = await openAdd();
    fillRichText(field(dialog, "Description"), "Catatan sendiri.");
    await fetchCve(dialog);
    expect(richTextOf(field(dialog, "Description"))).toBe("Catatan sendiri.");
    const copy = within(dialog).getByRole("button", { name: "Copy to description" });
    await userEvent.click(copy);
    expect(richTextOf(field(dialog, "Description"))).toBe("Catatan sendiri.\n\nA cross site scripting vulnerability.");
    expect(copy).toBeDisabled();
    expect(within(dialog).getByText(/CWE-79, CWE-94/)).toBeInTheDocument();
  });

  it("deskripsi NVD yang sudah diberi format tetap dianggap sudah disalin", async () => {
    const dialog = await openAdd();
    await fetchCve(dialog);
    const copy = within(dialog).getByRole("button", { name: "Copy to description" });
    await userEvent.click(copy);
    const box = field(dialog, "Description");
    await userEvent.click(box);
    fireEvent.keyDown(box, { key: "a", code: "KeyA", ctrlKey: true });
    await userEvent.click(within(dialog).getByRole("button", { name: "Bold" }));
    expect(box.querySelector("strong")).toHaveTextContent("A cross site scripting vulnerability.");
    expect(copy).toBeDisabled();
  });

  it("pentester juga bisa mengambil saat mengajukan", async () => {
    const dialog = await openAdd("pentester");
    await fetchCve(dialog);
    expect(field(dialog, "CVSS").value).toBe(V31);
  });

  it.each([
    ["dimatikan", () => api.getNvdStatus.mockResolvedValue({ enabled: false })],
    ["tidak bisa dibaca", () => api.getNvdStatus.mockRejectedValue(new Error("route not found"))],
  ])("tanpa NVD bila fitur %s: CVE tetap bisa dipasang", async (_, arrange) => {
    arrange();
    const dialog = await openAdd();
    type(dialog, "Title", "XSS");
    type(dialog, "Severity", "Medium");
    await waitFor(() => expect(api.getNvdStatus).toHaveBeenCalled());
    await pickCve(dialog);
    expect(within(dialog).queryByRole("button", { name: "Fetch from NVD" })).not.toBeInTheDocument();
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(created()).toMatchObject({ cve_id: "CVE-2025-5628", cve_ids: ["CVE-2025-5628"] });
    expect(api.lookupCve).not.toHaveBeenCalled();
  });

  it("draf tambah tidak hilang saat dialog tertutup", async () => {
    const dialog = await openAdd();
    type(dialog, "Title", "Draf XSS");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "Add to catalog" }));
    expect(field(screen.getByRole("dialog"), "Title").value).toBe("Draf XSS");
  });
});

describe("katalog: mengedit entri", () => {
  // Kurung kurawal wajib: fungsi yang dikembalikan beforeEach dipanggil Vitest sebagai pembersih.
  beforeEach(() => {
    api.lookupCve.mockImplementation(answers);
  });

  it("terisi dari entri dan menyimpan seluruh isinya, sumber lama tetap", async () => {
    await mount();
    const dialog = await openEdit("XSS di Add Menu");
    expect(within(dialog).getByText("Edit catalog entry")).toBeInTheDocument();
    expect(field(dialog, "Title").value).toBe("XSS di Add Menu");
    expect(within(selected(dialog)!).getByText("CVE-2025-5628")).toBeInTheDocument();
    expect(api.lookupCve).not.toHaveBeenCalled();
    expect(field(dialog, "CVSS").value).toBe(V31);
    expect(field(dialog, "Severity").value).toBe("Medium");
    expect(within(dialog).getByText("From NVD, fetched 4 Dec 2026")).toBeInTheDocument();
    type(dialog, "Title", "XSS tersimpan");
    save(dialog);
    await waitFor(() => expect(api.updateCatalog).toHaveBeenCalled());
    const [id, body] = updated();
    expect(id).toBe(1);
    expect(body).toEqual({ title: "XSS tersimpan", severity: "Medium", asset_types: [], description: "", remediation_recommendation: "", impact: "", references: "", cwe: "", cve_id: "CVE-2025-5628", cvss_source: "nvd@nist.gov", cvss_vector: V31 });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.createCatalog).not.toHaveBeenCalled();
  });

  it("mengambil ulang tidak menimpa pilihan tersimpan yang bukan urutan pertama", async () => {
    api.listCatalog.mockImplementation(async (q: { status?: string } = {}) =>
      q.status === "approved" ? [{ ...fromNvd, cvss_vector: V40, cvss_version: "4.0", cvss_score: 5.1, cvss_source: "cna@vuldb.com" }] : []);
    await mount();
    const dialog = await openEdit("XSS di Add Menu");
    await userEvent.click(await fetchButton(dialog));
    await within(dialog).findByText("3 assessments found. Pick one.");
    expect(field(dialog, "CVSS").value).toBe(V40);
    expect(radios(dialog)[2]).toBeChecked();
  });

  it("entri lama tanpa CVE dan dengan skor manual disimpan tanpa berubah", async () => {
    await mount();
    const dialog = await openEdit("SQL Injection");
    expect(field(dialog, "CVSS score").value).toBe("8.1");
    expect(within(dialog).getByText("Manual")).toBeInTheDocument();
    save(dialog);
    await waitFor(() => expect(api.updateCatalog).toHaveBeenCalled());
    expect(updated()[1]).toEqual({ title: "SQL Injection", severity: "High", asset_types: [], description: "", remediation_recommendation: "", impact: "", references: "", cwe: "", cvss_score: 8.1 });
  });

  it("membuka baris lain menampilkan isian baris itu, bukan sisa yang tadi", async () => {
    await mount();
    let dialog = await openEdit("XSS di Add Menu");
    type(dialog, "Title", "Not saved yet");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    dialog = await openEdit("SQL Injection");
    expect(field(dialog, "Title").value).toBe("SQL Injection");
    expect(selected(dialog)).not.toBeInTheDocument();
  });

  it("CVE lama yang tidak ada di daftar tetap jadi sumber, tanpa ikut dikirim sebagai kaitan", async () => {
    api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "approved" ? [{ ...fromNvd, cve_id: "CVE-2019-0001", cvss_source: null }] : []));
    await mount();
    const dialog = await openEdit("XSS di Add Menu");
    await pickCve(dialog, "CVE-2021-44228");
    save(dialog);
    await waitFor(() => expect(api.updateCatalog).toHaveBeenCalled());
    expect(updated()[1]).toMatchObject({ cve_id: "CVE-2019-0001", cve_ids: ["CVE-2021-44228"] });
  });

  it("gagal menyimpan tetap membuka dialog dengan pesannya", async () => {
    api.updateCatalog.mockRejectedValue(new Error("CVSS data does not match NVD, fetch it again from NVD."));
    await mount();
    const dialog = await openEdit("XSS di Add Menu");
    save(dialog);
    expect(await within(dialog).findByText("CVSS data does not match NVD, fetch it again from NVD.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
