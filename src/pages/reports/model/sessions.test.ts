import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "@/entities/finding";
import type { ReportFormData, ReportPart } from "@/entities/report";
import { ApiError } from "@/shared/api";
import { changeCover, detailsErrors, detailsSession, findingSession, textSession, type DetailsDraft } from "./sessions";

const api = vi.hoisted(() => ({
  getFinding: vi.fn(), updateFinding: vi.fn(), arrangeEvidence: vi.fn(),
  getReportForm: vi.fn(), saveReportForm: vi.fn(), listReportParts: vi.fn(), saveReportText: vi.fn(),
}));
vi.mock("@/entities/finding", async (load) => ({ ...(await load<object>()), getFinding: api.getFinding, updateFinding: api.updateFinding, arrangeEvidence: api.arrangeEvidence }));
vi.mock("@/entities/report", async (load) => ({ ...(await load<object>()), getReportForm: api.getReportForm, saveReportForm: api.saveReportForm, listReportParts: api.listReportParts, saveReportText: api.saveReportText }));

const details: DetailsDraft = {
  report_type: "Initial Report", version: "1.0", report_date: "2026-11-20", writer_name: "Tia", consultants: ["", ""], pm_name: "Budi",
  history: [{ date: "2026-11-20", version: "1.0", description: "Dokumen Initial Report Solusi Jasa Pentest (VAPT) PT Klien" }],
  include_screenshots: true, include_closed: true, watermark: true,
};
const form = (over: Partial<ReportFormData["form"]> = {}): ReportFormData => ({
  form: { ...details, revision: 3, ...over },
  project: { project_id: 4, project_name: "VAPT", client_name: "PT Klien" }, assets: [],
});
const finding = (over: Partial<Finding> = {}): Finding => ({
  vulna_id: 9, project_id: 4, asset_id: 6, pentester_id: 1, custom_title: "SQL Injection", finding_code: "ABC-H-001", severity: "High",
  status: "open", status_note: "", description: "Lama", cwe: "CWE-89", cvss_vector: "", updated_at: "2026-12-22T09:00:00.000001Z",
  asset: { assets_id: 6, asset_name: "Portal", asset_type: "web", domain: "portal.test" } as Finding["asset"],
  evidences: [
    { evidence_id: 1, file_name: "a.png", s3_bucket: "local", s3_key: "a", caption: "Satu" },
    { evidence_id: 2, file_name: "b.png", s3_bucket: "local", s3_key: "b" },
    { evidence_id: 3, file_name: "lama.pdf", s3_bucket: "arsip", s3_key: "c" },
  ],
  ...over,
});

beforeEach(() => { vi.resetAllMocks(); });

describe("report details", () => {
  it("mengirim seluruh form dengan revisi yang terakhir dibaca", async () => {
    api.saveReportForm.mockImplementation(async (_: number, sent: ReportFormData["form"]) => form({ ...sent, revision: 4 }));
    const onSaved = vi.fn();
    const session = detailsSession(form(), onSaved);
    session.update({ consultants: ["Rina"] });
    expect(await session.flush()).toBe(true);
    expect(api.saveReportForm).toHaveBeenCalledWith(4, { ...details, consultants: ["Rina"], revision: 3 });
    session.update({ watermark: false });
    await session.flush();
    expect(api.saveReportForm).toHaveBeenLastCalledWith(4, expect.objectContaining({ revision: 4, watermark: false }));
    expect(onSaved).toHaveBeenCalledTimes(2);
  });

  it("menyebut isian yang belum sah", () => {
    expect(detailsErrors(details)).toEqual({});
    expect(detailsErrors({ ...details, version: " ", history: [{ date: "", version: "1", description: "" }] })).toEqual({
      version: "Version is required", "history.0.date": "Date is required",
    });
  });

  it("baris riwayat terakhir ikut sampul selama masih sama", () => {
    const rows = [{ date: "2026-10-01", version: "0.9", description: "Draf Initial Report" }, ...details.history];
    const draft = { ...details, history: rows };
    expect(changeCover(draft, { version: "1.1" }).history).toEqual([rows[0], { ...rows[1], version: "1.1" }]);
    expect(changeCover(draft, { report_date: "2026-12-01" }).history![1]!.date).toBe("2026-12-01");
    expect(changeCover(draft, { report_type: "Final Report" }).history).toEqual([rows[0], { ...rows[1], description: "Dokumen Final Report Solusi Jasa Pentest (VAPT) PT Klien" }]);
    const own = { ...details, history: [{ date: "2026-01-01", version: "7", description: "Tulisan sendiri" }] };
    expect(changeCover(own, { version: "2.0", report_date: "2026-12-01", report_type: "Final Report" }).history).toEqual(own.history);
    expect(changeCover({ ...details, history: [] }, { version: "2" })).toEqual({ version: "2" });
  });
});

describe("teks template", () => {
  const part = (name: string, text: string, revision = 0): ReportPart => ({ part: name, text, template_text: "T", status: "in_progress", revision });

  it("1.2 menyimpan teks pembuka dan tujuan sendiri-sendiri, hanya yang berubah", async () => {
    api.saveReportText.mockImplementation(async (_: number, name: string, text: string, revision: number) => part(name, text, revision + 1));
    const session = textSession(4, [part("project_summary", "Pembuka", 2), part("objective", "Tujuan", 5)], ["project_summary", "objective"], vi.fn());
    session.update({ objective: "Tujuan baru" });
    expect(await session.flush()).toBe(true);
    expect(api.saveReportText.mock.calls).toEqual([[4, "objective", "Tujuan baru", 5]]);
    session.update({ project_summary: "Pembuka baru", objective: "Lagi" });
    await session.flush();
    expect(api.saveReportText.mock.calls.slice(1)).toEqual([[4, "project_summary", "Pembuka baru", 2], [4, "objective", "Lagi", 6]]);
  });

  it("satu teks tersimpan dan satunya gagal: dicoba lagi tanpa dianggap bertabrakan dengan diri sendiri", async () => {
    const session = textSession(4, [part("project_summary", "Pembuka", 2), part("objective", "Tujuan", 5)], ["project_summary", "objective"], vi.fn());
    api.saveReportText.mockResolvedValueOnce(part("project_summary", "Pembuka baru", 3)).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0));
    session.update({ project_summary: "Pembuka baru ", objective: "Tujuan baru" });
    expect(await session.flush()).toBe(false);
    api.saveReportText.mockImplementation(async (_: number, name: string, text: string, revision: number) => {
      if (name === "project_summary" && revision !== 3) throw new ApiError("Someone else changed this part", 409);
      return part(name, text, revision + 1);
    });
    api.listReportParts.mockResolvedValue([part("project_summary", "Pembuka baru", 3), part("objective", "Tujuan", 5)]);
    expect(await session.flush()).toBe(true);
    expect(session.getState()).toMatchObject({ conflicts: [], draft: { objective: "Tujuan baru" } });
    expect(api.saveReportText).toHaveBeenLastCalledWith(4, "objective", "Tujuan baru", 5);
  });
});

describe("temuan", () => {
  it("hanya mengirim isian yang berubah, dengan updated_at yang terakhir dibaca", async () => {
    api.updateFinding.mockImplementation(async (_: number, body: Partial<Finding>) => finding({ ...body, updated_at: "2026-12-22T09:05:00Z" }));
    const session = findingSession(finding(), vi.fn());
    session.update({ description: "Baru " });
    expect(await session.flush()).toBe(true);
    expect(api.updateFinding).toHaveBeenCalledWith(9, { description: "Baru ", updated_at: "2026-12-22T09:00:00.000001Z" });
    session.update({ cvss_base_score: "7.5", cve_ids: ["CVE-2026-1"] });
    await session.flush();
    expect(api.updateFinding).toHaveBeenLastCalledWith(9, { cvss_vector: "", cvss_base_score: 7.5, cve_ids: ["CVE-2026-1"], updated_at: "2026-12-22T09:05:00Z" });
    expect(api.arrangeEvidence).not.toHaveBeenCalled();
  });

  it("nama target bawaan dari asset tidak dianggap perubahan", () => {
    const session = findingSession(finding(), vi.fn());
    expect(session.getState().draft).toMatchObject({ app_name: "Portal", ip_domain: "portal.test" });
    session.update({});
    expect(session.unsaved).toBe(false);
  });

  const photo = (evidence_id: number, caption = "") => ({ evidence_id, file_name: `${evidence_id}.png`, s3_bucket: "local", s3_key: String(evidence_id), caption });
  /** Server foto: menyimpan urutan dan keterangan, menolak foto yang sudah tidak ada. */
  const photoServer = (...photos: ReturnType<typeof photo>[]) => {
    let stored = photos;
    api.getFinding.mockImplementation(async () => finding({ evidences: stored }));
    api.arrangeEvidence.mockImplementation(async (_: number, sent: { evidence_id: number; caption: string }[]) => {
      if (sent.some((s) => !stored.some((p) => p.evidence_id === s.evidence_id))) throw new ApiError("evidence not found", 404);
      stored = sent.map((s) => photo(s.evidence_id, s.caption.trim()));
    });
    return { get captions() { return stored.map((p) => [p.evidence_id, p.caption]); }, set: (...next: ReturnType<typeof photo>[]) => { stored = next; } };
  };

  it("urutan dan keterangan foto disimpan lewat alamat foto, tanpa menyentuh isi temuan", async () => {
    photoServer(photo(1, "Satu"), photo(2));
    const session = findingSession(finding(), vi.fn());
    expect(session.getState().draft.photos).toEqual([{ evidence_id: 1, caption: "Satu" }, { evidence_id: 2, caption: "" }]);
    const photos = [{ evidence_id: 2, caption: "Dua" }, { evidence_id: 1, caption: "Satu" }];
    session.update({ photos });
    expect(await session.flush()).toBe(true);
    expect(api.arrangeEvidence).toHaveBeenCalledWith(9, photos);
    expect(api.updateFinding).not.toHaveBeenCalled();
  });

  it("foto yang sudah dihapus orang lain dilewati, sisanya tetap tersimpan", async () => {
    const server = photoServer(photo(2));
    const session = findingSession(finding(), vi.fn());
    session.update({ photos: [{ evidence_id: 1, caption: "Satu" }, { evidence_id: 2, caption: "Dua" }] });
    expect(await session.flush()).toBe(true);
    expect(server.captions).toEqual([[2, "Dua"]]);
  });

  it("keterangan foto lain yang ditulis orang lain tidak tertimpa", async () => {
    const server = photoServer(photo(1, "Punya dia"), photo(2), photo(3, "Foto barunya"));
    const session = findingSession(finding(), vi.fn());
    session.update({ photos: [{ evidence_id: 2, caption: "Dua " }, { evidence_id: 1, caption: "Satu" }] });
    expect(await session.flush()).toBe(true);
    expect(server.captions).toEqual([[2, "Dua"], [1, "Punya dia"], [3, "Foto barunya"]]);
    // Spasi di ujung dirapikan server; simpanan berikutnya tidak menganggapnya perubahan orang lain.
    session.update({ photos: [{ evidence_id: 2, caption: "Dua lagi" }, { evidence_id: 1, caption: "Punya dia" }, { evidence_id: 3, caption: "Foto barunya" }] });
    expect(await session.flush()).toBe(true);
    expect(server.captions[0]).toEqual([2, "Dua lagi"]);
  });

  it("keterangan foto yang sama ditulis berdua: ditanyakan dulu", async () => {
    const server = photoServer(photo(1, "Punya dia"), photo(2));
    const session = findingSession(finding(), vi.fn());
    session.update({ photos: [{ evidence_id: 1, caption: "Punyaku" }, { evidence_id: 2, caption: "" }] });
    expect(await session.flush()).toBe(false);
    expect(session.getState()).toMatchObject({ status: "conflict", conflicts: [{ field: "photos" }] });
    expect(server.captions[0]).toEqual([1, "Punya dia"]);
    await session.resolve("photos", "mine");
    expect(server.captions[0]).toEqual([1, "Punyaku"]);
  });

  it("foto baru selesai diunggah sambil mengetik keterangan: digabung, tidak ditanyakan", async () => {
    photoServer(photo(1, "Satu"), photo(2), photo(4));
    const session = findingSession(finding(), vi.fn());
    session.update({ photos: [{ evidence_id: 1, caption: "Satu" }, { evidence_id: 2, caption: "Dua" }] });
    await session.refresh();
    expect(session.getState()).toMatchObject({ status: "dirty", conflicts: [], draft: { photos: [{ evidence_id: 1 }, { evidence_id: 2, caption: "Dua" }, { evidence_id: 4 }] } });
    session.discard();
  });

  it("menahan simpan sampai isiannya sah", async () => {
    const session = findingSession(finding(), vi.fn());
    session.update({ status: "closed_with_note" });
    expect(session.getState()).toMatchObject({ status: "invalid", message: "Enter why the finding is closed with a note" });
    session.update({ status: "open", finding_code: "" });
    expect(session.getState()).toMatchObject({ status: "invalid", message: "Finding code is required" });
    api.updateFinding.mockResolvedValue(finding({ status: "closed_with_note", status_note: "Risiko diterima", updated_at: "2026-12-22T10:00:00Z" }));
    session.update({ finding_code: "ABC-H-001", status: "closed_with_note", status_note: "Risiko diterima" });
    expect(await session.flush()).toBe(true);
    expect(api.updateFinding).toHaveBeenCalledWith(9, expect.objectContaining({ status: "closed_with_note", status_note: "Risiko diterima" }));
  });

  it("temuan diubah pentester di saat yang sama: isian lain digabung, isian yang sama ditanyakan", async () => {
    const theirs = finding({ impact: "Dari pentester", description: "Versi pentester", updated_at: "2026-12-22T09:30:00Z" });
    api.updateFinding.mockRejectedValueOnce(new ApiError("Someone else changed this finding", 409));
    api.getFinding.mockResolvedValue(theirs);
    const session = findingSession(finding(), vi.fn());
    session.update({ description: "Versi writer" });
    expect(await session.flush()).toBe(false);
    expect(session.getState()).toMatchObject({ status: "conflict", conflicts: [{ field: "description", theirs: "Versi pentester" }], draft: { impact: "Dari pentester", description: "Versi writer" } });
    api.updateFinding.mockResolvedValue({ ...theirs, description: "Versi writer", updated_at: "2026-12-22T09:31:00Z" });
    await session.resolve("description", "mine");
    expect(api.updateFinding).toHaveBeenLastCalledWith(9, { description: "Versi writer", updated_at: "2026-12-22T09:30:00Z" });
    expect(session.unsaved).toBe(false);
  });
});
