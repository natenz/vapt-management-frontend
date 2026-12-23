import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogVulna, CweResult } from "@/entities/catalog";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { fillRichText, richTextOf } from "@/shared/testing/rich-text";
import { pickRowAction } from "@/shared/testing/row-actions";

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
  getNvdStatus: vi.fn(),
  getCweStatus: vi.fn(),
  lookupCwe: vi.fn(),
}));
vi.mock("@/entities/catalog", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/entities/catalog")>()), ...api }));

const ssrf: CatalogVulna = {
  vulna_id: 1, title: "SSRF", severity: "High", status: "approved",
  impact: "Dampak SSRF", references: "https://cwe.mitre.org/data/definitions/918.html", cwe: "CWE-918",
};
const plain: CatalogVulna = { vulna_id: 2, title: "Weak Password", severity: "Medium", status: "approved" };

const answer: CweResult = {
  cwe: "CWE-89", title: "SQL Injection resmi", description: "Deskripsi CWE", impact: "Impact CWE",
  recommendation: "- Implementation: pakai prepared statement", references: "https://cwe.mitre.org/data/definitions/89.html",
  fetched_at: "2026-12-08T03:00:00Z", from_cache: false, stale: false,
};

async function mount(entries: CatalogVulna[] = [ssrf, plain]) {
  api.listCatalog.mockImplementation(async (q: { status?: string } = {}) => (q.status === "approved" ? entries : []));
  useSession.setState({
    token: "tok",
    user: sessionUserFor("tech_lead", 2),
  });
  const { CatalogPage } = await import("./catalog-page");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={["/catalog"]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText(entries[0]!.title);
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.getNvdStatus.mockResolvedValue({ enabled: false });
  api.getCweStatus.mockResolvedValue({ enabled: true });
  api.lookupCwe.mockResolvedValue(answer);
  api.createCatalog.mockResolvedValue(ssrf);
  api.updateCatalog.mockResolvedValue(ssrf);
});
afterEach(cleanup);

const row = (title: string) => screen.getByText(title).closest("tr") as HTMLElement;
const field = (dialog: HTMLElement, label: string) => within(dialog).getByLabelText(label) as HTMLInputElement;
const type = (dialog: HTMLElement, label: string, value: string) => fireEvent.change(field(dialog, label), { target: { value } });
const text = (dialog: HTMLElement, label: string) => richTextOf(field(dialog, label));
const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
const fill = (dialog: HTMLElement) => within(dialog).findByRole("button", { name: "Fill all from CWE" });

async function openAdd() {
  await userEvent.click(screen.getByRole("button", { name: "Add to catalog" }));
  return screen.getByRole("dialog");
}

describe("katalog: CWE di tabel", () => {
  it("menulis CWE di bawah judul, bisa dicari, dan menampilkan keterangan hak cipta MITRE", async () => {
    await mount();
    expect(within(row("SSRF")).getByText("CWE-918")).toBeInTheDocument();
    expect(screen.getByText(/The MITRE Corporation/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "cwe-918" } });
    await waitFor(() => expect(screen.queryByText("Weak Password")).not.toBeInTheDocument());
    expect(screen.getByText("SSRF")).toBeInTheDocument();
  });

  it("tanpa entri ber-CWE tidak ada keterangan MITRE", async () => {
    await mount([plain]);
    expect(screen.queryByText(/The MITRE Corporation/)).not.toBeInTheDocument();
  });
});

describe("katalog: impact, referensi, dan CWE di dialog", () => {
  it("menampilkan isi tersimpan dan mengirimnya kembali saat disimpan", async () => {
    await mount();
    await pickRowAction("SSRF", "Edit");
    const dialog = screen.getByRole("dialog");
    expect(field(dialog, "CWE ID (optional)").value).toBe("CWE-918");
    expect(text(dialog, "Impact")).toBe("Dampak SSRF");
    fillRichText(field(dialog, "References"), "https://example.com");
    save(dialog);
    await waitFor(() => expect(api.updateCatalog).toHaveBeenCalled());
    expect(api.updateCatalog.mock.calls[0]![1]).toMatchObject({ cwe: "CWE-918", impact: "Dampak SSRF", references: "https://example.com" });
  });

  it("mengisi hanya kolom yang masih kosong dari CWE", async () => {
    await mount();
    const dialog = await openAdd();
    type(dialog, "Title", "SQL Injection");
    type(dialog, "CWE ID (optional)", "cwe-89");
    await userEvent.click(await fill(dialog));
    await waitFor(() => expect(text(dialog, "Impact")).toBe("Impact CWE"));
    expect(api.lookupCwe).toHaveBeenCalledWith("CWE-89");
    expect(field(dialog, "Title").value).toBe("SQL Injection");
    expect(field(dialog, "CWE ID (optional)").value).toBe("CWE-89");
    expect(text(dialog, "Description")).toBe("Deskripsi CWE");
    expect(text(dialog, "Remediation recommendation")).toBe(answer.recommendation);
    expect(text(dialog, "References")).toBe(answer.references);
    expect(field(dialog, "Severity").value).toBe("");
    expect(within(dialog).getByText(/Filled from CWE-89/)).toBeInTheDocument();
  });

  it("isian dari CWE disimpan persis seperti sumbernya", async () => {
    await mount();
    const dialog = await openAdd();
    type(dialog, "CWE ID (optional)", "CWE-89");
    fireEvent.change(field(dialog, "Severity"), { target: { value: "High" } });
    await userEvent.click(await fill(dialog));
    await waitFor(() => expect(text(dialog, "Impact")).toBe("Impact CWE"));
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(api.createCatalog.mock.calls[0]![0]).toMatchObject({
      description: answer.description, impact: answer.impact, remediation_recommendation: answer.recommendation, references: answer.references,
    });
  });

  it("judul kosong diisi nama resmi CWE", async () => {
    await mount();
    const dialog = await openAdd();
    type(dialog, "CWE ID (optional)", "89");
    await userEvent.click(await fill(dialog));
    await waitFor(() => expect(field(dialog, "Title").value).toBe("SQL Injection resmi"));
  });

  it("bentuk yang salah tidak dikirim ke server", async () => {
    await mount();
    const dialog = await openAdd();
    type(dialog, "CWE ID (optional)", "SQLI");
    await userEvent.click(await fill(dialog));
    expect(await within(dialog).findByText("Invalid CWE format (example: CWE-89).")).toBeInTheDocument();
    expect(api.lookupCwe).not.toHaveBeenCalled();
  });

  it("menampilkan pesan dari server bila gagal", async () => {
    api.lookupCwe.mockRejectedValue(new Error("The server cannot reach the CWE service."));
    await mount();
    const dialog = await openAdd();
    type(dialog, "CWE ID (optional)", "CWE-89");
    await userEvent.click(await fill(dialog));
    expect(await within(dialog).findByText("The server cannot reach the CWE service.")).toBeInTheDocument();
  });

  it("tombol tidak ada bila fitur dimatikan", async () => {
    api.getCweStatus.mockResolvedValue({ enabled: false });
    await mount();
    const dialog = await openAdd();
    await waitFor(() => expect(api.getCweStatus).toHaveBeenCalled());
    expect(within(dialog).queryByRole("button", { name: "Fill all from CWE" })).not.toBeInTheDocument();
  });
});

describe("katalog: format teks di dialog", () => {
  const payload = "<img src=x onerror=alert(1)> **x** _y_ arr[i]";
  const formatted: CatalogVulna = {
    vulna_id: 3, title: "XSS", severity: "High", status: "approved",
    description: payload, impact: "Data [b]bocor[/b]:\n- satu\n- dua", remediation_recommendation: "1. Buka [code]/login[/code]", references: "",
  };

  it("teks tersimpan tampil dengan formatnya, payload tampil seperti diketik, dan menyimpan tidak mengubahnya", async () => {
    await mount([formatted]);
    await pickRowAction("XSS", "Edit");
    const dialog = screen.getByRole("dialog");
    expect(field(dialog, "Impact").querySelector("strong")).toHaveTextContent("bocor");
    expect(text(dialog, "Impact")).toBe("Data bocor:\n- satu\n- dua");
    expect(field(dialog, "Remediation recommendation").querySelector("code")).toHaveTextContent("/login");
    expect(text(dialog, "Description")).toBe(payload);
    expect(field(dialog, "Description").querySelector("img, strong, em")).toBeNull();
    save(dialog);
    await waitFor(() => expect(api.updateCatalog).toHaveBeenCalled());
    expect(api.updateCatalog.mock.calls[0]![1]).toMatchObject({
      description: payload, impact: formatted.impact, remediation_recommendation: formatted.remediation_recommendation,
    });
  });

  it("satu toolbar untuk keempat kotak teks", async () => {
    await mount();
    const dialog = await openAdd();
    const tool = (name: string) => within(within(dialog).getByRole("toolbar", { name: "Text formatting" })).getByRole("button", { name });
    fireEvent.change(field(dialog, "Title"), { target: { value: "XSS" } });
    fireEvent.change(field(dialog, "Severity"), { target: { value: "High" } });
    await userEvent.click(field(dialog, "Impact"));
    await userEvent.click(tool("Bold"));
    await userEvent.keyboard("bocor");
    await userEvent.click(field(dialog, "References"));
    await userEvent.click(tool("Bulleted list"));
    await userEvent.keyboard("https://example.com");
    save(dialog);
    await waitFor(() => expect(api.createCatalog).toHaveBeenCalled());
    expect(api.createCatalog.mock.calls[0]![0]).toMatchObject({ description: "", impact: "[b]bocor[/b]", references: "- https://example.com" });
  });

  it("isian CWE tidak menimpa teks yang ditulis sendiri, termasuk yang berformat", async () => {
    await mount([{ ...formatted, cwe: "CWE-89", references: "" }]);
    await pickRowAction("XSS", "Edit");
    const dialog = screen.getByRole("dialog");
    await userEvent.click(await fill(dialog));
    await waitFor(() => expect(text(dialog, "References")).toBe(answer.references));
    expect(text(dialog, "Impact")).toBe("Data bocor:\n- satu\n- dua");
    expect(field(dialog, "Impact").querySelector("strong")).toHaveTextContent("bocor");
    expect(text(dialog, "Description")).toBe(payload);
  });

  it("teks yang terlalu panjang memberi pesan di kotaknya", async () => {
    await mount([{ ...formatted, references: "x".repeat(10001) }]);
    await pickRowAction("XSS", "Edit");
    const dialog = screen.getByRole("dialog");
    save(dialog);
    expect(await within(dialog).findByText("References can be at most 10000 characters")).toBeInTheDocument();
    expect(field(dialog, "References")).toHaveAttribute("aria-invalid", "true");
    expect(field(dialog, "References")).toHaveFocus();
    expect(api.updateCatalog).not.toHaveBeenCalled();
  });

  it("entri baru yang belum disimpan masih ada saat popup dibuka lagi", async () => {
    await mount();
    const dialog = await openAdd();
    fillRichText(field(dialog, "Description"), "Belum selesai");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(text(await openAdd(), "Description")).toBe("Belum selesai");
  });
});
