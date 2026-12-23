import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFinding, updateFinding } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor } from "@/shared/testing/default-access";
import { fillRichText, richTextOf } from "@/shared/testing/rich-text";
import { pickOnlyRowAction } from "@/shared/testing/row-actions";
import { FindingsPanel } from "./findings-panel";

// Judul temuan sekaligus pilihan katalog: daftar saran menggantikan dropdown Category.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
const nameBox = () => screen.getByRole("combobox", { name: /^(Vulnerability Name|Finding title)$/ });
const pick = (name: RegExp) => { fireEvent.click(nameBox()); fireEvent.click(within(screen.getByRole("listbox", { name: "From catalog" })).getByRole("option", { name })); };

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  createFinding: vi.fn(),
  updateFinding: vi.fn(),
  uploadEvidence: vi.fn(),
  listFindings: vi.fn().mockResolvedValue([]),
}));

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"; // 8.1 High
const V31_OTHER = "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"; // 9.8 Critical
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createFinding).mockResolvedValue({ vulna_id: 123 } as Awaited<ReturnType<typeof createFinding>>);
  vi.mocked(updateFinding).mockResolvedValue({} as Awaited<ReturnType<typeof updateFinding>>);
});
afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

function renderPanel(catalog: unknown[] = []) {
  useSession.setState({
    user: sessionUserFor("pentester", 5),
  });
  const project: ProjectDetail = {
    project_id: 42, project_name: "Portal pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    status: { status_process_id: 1, status_name: "Analysis" },
    assets: [{ assets_id: 8, asset_name: "Portal", asset_type: "web", domain: "portal.example.test", mandays: 10, project_id: 42 }],
    mandays: [{ mandays_id: 1, asset_id: 8, pentester_id: 5, allocated_mandays: 10 }],
    resources: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 42], []);
  client.setQueryData(["catalog", "approved"], catalog);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

function openCreate(severity = "High") {
  fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
  fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Temuan uji" } });
  if (severity) fireEvent.change(screen.getByLabelText("Severity"), { target: { value: severity } });
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save finding" }));
const sentCreate = () => vi.mocked(createFinding).mock.calls.at(-1)![1] as Record<string, unknown>;

describe("form tambah temuan: CVSS", () => {
  it("vector yang diketik (dengan spasi dan urutan acak) dikirim kanonik, tanpa skor dan tanpa teks lama", async () => {
    renderPanel();
    openCreate();
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: " CVSS:3.1/A:N/I:H/C:H/S:U/UI:N/PR:L/AC:L/AV:N \n" } });
    expect(screen.getByText(/Score 8\.1 · High/)).toBeInTheDocument();
    save();
    await waitFor(() => expect(createFinding).toHaveBeenCalled());
    expect(sentCreate()).toMatchObject({ cvss_vector: V31 });
    expect(sentCreate()).not.toHaveProperty("cvss_base_score");
    expect(sentCreate()).not.toHaveProperty("cvss_score");
  });

  it("tanpa CVSS tidak ada kunci CVSS yang dikirim", async () => {
    renderPanel();
    openCreate();
    save();
    await waitFor(() => expect(createFinding).toHaveBeenCalled());
    for (const key of ["cvss_vector", "cvss_base_score", "cvss_score"]) expect(sentCreate()).not.toHaveProperty(key);
  });

  it("skor manual tanpa vector dikirim sebagai angka, koma desimal diterima", async () => {
    renderPanel();
    openCreate("High");
    fireEvent.change(screen.getByLabelText("CVSS score"), { target: { value: "7,5" } });
    save();
    await waitFor(() => expect(createFinding).toHaveBeenCalled());
    expect(sentCreate()).toMatchObject({ cvss_base_score: 7.5 });
    expect(sentCreate()).not.toHaveProperty("cvss_vector");
  });

  it("vector terpotong menahan penyimpanan dan menyebut metrik yang kurang", async () => {
    renderPanel();
    openCreate();
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: "CVSS:3.1/AV:N" } });
    save();
    expect(await screen.findByText(/Missing base metrics: AC/)).toBeInTheDocument();
    expect(createFinding).not.toHaveBeenCalled();
  });

  it("skor manual yang salah menahan penyimpanan", async () => {
    renderPanel();
    openCreate();
    fireEvent.change(screen.getByLabelText("CVSS score"), { target: { value: "abc" } });
    save();
    expect(await screen.findByText(/Enter a score from 0 to 10/)).toBeInTheDocument();
    expect(createFinding).not.toHaveBeenCalled();
  });

  it("vector v4.0 cukup sendiri: skornya dihitung dan hanya vector yang dikirim", async () => {
    renderPanel();
    openCreate("Medium");
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: V40 } });
    expect(screen.getByText(/Score 5\.1 · Medium/)).toBeInTheDocument();
    save();
    await waitFor(() => expect(createFinding).toHaveBeenCalled());
    expect(sentCreate()).toMatchObject({ cvss_vector: V40 });
    expect(sentCreate()).not.toHaveProperty("cvss_base_score");
  });

  it("kalkulator membangun vector v4.0 yang ikut terkirim", async () => {
    renderPanel();
    openCreate();
    await userEvent.click(screen.getByRole("button", { name: "Calculator" }));
    for (const [metric, value] of [
      ["Attack Vector (AV)", "Network"], ["Attack Complexity (AC)", "Low"], ["Attack Requirements (AT)", "None"], ["Privileges Required (PR)", "Low"],
      ["User Interaction (UI)", "Passive"], ["Vulnerable System Confidentiality (VC)", "None"], ["Vulnerable System Integrity (VI)", "Low"],
      ["Vulnerable System Availability (VA)", "None"], ["Subsequent System Confidentiality (SC)", "None"], ["Subsequent System Integrity (SI)", "None"],
      ["Subsequent System Availability (SA)", "None"],
    ] as const) await userEvent.click(within(screen.getByRole("group", { name: metric })).getByRole("button", { name: value }));
    expect(screen.getByLabelText("CVSS")).toHaveValue(V40);
    save();
    await waitFor(() => expect(createFinding).toHaveBeenCalled());
    expect(sentCreate()).toMatchObject({ cvss_vector: V40 });
  }, 20_000);

  it("severity yang beda dari rating hanya diperingatkan, tidak menahan penyimpanan", async () => {
    renderPanel();
    openCreate("Critical");
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: V31 } });
    expect(screen.getByText(/does not match severity Critical/)).toBeInTheDocument();
    save();
    await waitFor(() => expect(createFinding).toHaveBeenCalledWith(42, expect.objectContaining({ severity: "Critical", cvss_vector: V31 })));
  });

  describe("memilih category dari katalog", () => {
    const entry = {
      vulna_id: 9, title: "XSS", severity: "High", status: "approved", cvss_score: 8.1, cvss_version: "3.1", cvss_vector: V31,
      description: "Deskripsi katalog", remediation_recommendation: "Rekomendasi katalog",
    };

    it("mengisi vector, deskripsi, dan rekomendasi, tetapi tidak menimpa yang sudah ditulis pengguna", async () => {
      renderPanel([entry]);
      fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
      fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
      fillRichText(screen.getByLabelText("Description"), "Tulisan saya");
      pick(/XSS/);
      expect(screen.getByLabelText("CVSS")).toHaveValue(V31);
      expect(screen.getByLabelText("Severity")).toHaveValue("High");
      expect(richTextOf(screen.getByLabelText("Description"))).toBe("Tulisan saya");
      expect(richTextOf(screen.getByLabelText("Recommendation"))).toBe("Rekomendasi katalog");
      fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "XSS di profil" } });
      save();
      await waitFor(() => expect(createFinding).toHaveBeenCalled());
      expect(sentCreate()).toMatchObject({ catalog_vulna_id: 9, cvss_vector: V31, description: "Tulisan saya", recommendation: "Rekomendasi katalog" });
    });

    it("mengisi deskripsi katalog bila kolomnya masih kosong", () => {
      renderPanel([entry]);
      fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
      fireEvent.change(screen.getByLabelText("Asset"), { target: { value: "8" } });
      pick(/XSS/);
      expect(richTextOf(screen.getByLabelText("Description"))).toBe("Deskripsi katalog");
    });
  });
});

describe("form edit temuan: CVSS", () => {
  const base = { vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5, finding_code: "VLN-42-001", custom_title: "Temuan uji", severity: "High", status: "open" };
  const structured = { ...base, cvss_score: `8.1 — ${V31}`, cvss_version: "3.1", cvss_vector: V31, cvss_base_score: 8.1 };

  async function openEdit(finding: Record<string, unknown>) {
    const client = renderPanel();
    client.setQueryData(["findings", 42], [finding]);
    await pickOnlyRowAction("Edit");
  }
  const saveEdit = () => fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  const sentUpdate = () => vi.mocked(updateFinding).mock.calls.at(-1)![1] as Record<string, unknown>;
  const noCvssKeys = () => {
    for (const key of ["cvss_vector", "cvss_base_score", "cvss_score"]) expect(sentUpdate()).not.toHaveProperty(key);
  };

  it("menyimpan tanpa mengubah CVSS tidak mengirim kunci CVSS apa pun", async () => {
    await openEdit(structured);
    expect(screen.getByLabelText("CVSS")).toHaveValue(V31);
    fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Judul baru" } });
    saveEdit();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    noCvssKeys();
  });

  it("baris lama (skor tanpa vector, teks terpotong) tidak ditulis ulang saat disimpan, dan teks lamanya tampil sebagai petunjuk", async () => {
    await openEdit({ ...base, cvss_score: "10.0 — CVSS:3.1/AV:N", cvss_base_score: 10 });
    expect(screen.getByLabelText("CVSS")).toHaveValue("");
    expect(screen.getByLabelText("CVSS score")).toHaveValue("10");
    expect(screen.getByText("10.0 — CVSS:3.1/AV:N")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Judul baru" } });
    saveEdit();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    noCvssKeys();
  });

  it("mengganti vector mengirim vector baru saja", async () => {
    await openEdit(structured);
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: V31_OTHER } });
    saveEdit();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    expect(sentUpdate()).toMatchObject({ cvss_vector: V31_OTHER });
    expect(sentUpdate()).not.toHaveProperty("cvss_base_score");
  });

  it("v4.0 tersimpan tidak ditulis ulang bila CVSS-nya tidak diubah", async () => {
    await openEdit({ ...base, cvss_score: `5.1 — ${V40}`, cvss_version: "4.0", cvss_vector: V40, cvss_base_score: 5.1 });
    expect(screen.queryByLabelText("CVSS score")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Vulnerability Name"), { target: { value: "Judul baru" } });
    saveEdit();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    noCvssKeys();
  });

  it("mengosongkan vector menghapus CVSS", async () => {
    await openEdit(structured);
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("CVSS score"), { target: { value: "" } });
    saveEdit();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    expect(sentUpdate()).toMatchObject({ cvss_vector: "" });
    expect(sentUpdate()).not.toHaveProperty("cvss_base_score");
  });

  it("dari vector ke skor manual", async () => {
    await openEdit(structured);
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("CVSS score"), { target: { value: "7,5" } });
    saveEdit();
    await waitFor(() => expect(updateFinding).toHaveBeenCalled());
    expect(sentUpdate()).toMatchObject({ cvss_vector: "", cvss_base_score: 7.5 });
  });

  it("vector yang rusak menahan penyimpanan", async () => {
    await openEdit(structured);
    fireEvent.change(screen.getByLabelText("CVSS"), { target: { value: "CVSS:3.1/AV:N" } });
    saveEdit();
    expect(await screen.findByText(/Missing base metrics: AC/)).toBeInTheDocument();
    expect(updateFinding).not.toHaveBeenCalled();
  });

  it("form edit memakai kalkulator yang sama dan mengikuti vector tersimpan", async () => {
    await openEdit(structured);
    await userEvent.click(screen.getByRole("button", { name: "Calculator" }));
    expect(within(screen.getByRole("group", { name: "CVSS 3.1 Calculator" })).getByLabelText("Attack Vector (AV)")).toHaveValue("N");
  });
});
