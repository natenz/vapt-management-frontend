import { describe, expect, it } from "vitest";
import type { Finding } from "@/entities/finding";
import type { ReportPart } from "@/entities/report";
import { contentVersion } from "./preview";

const part = (name: string, revision: number, status: ReportPart["status"] = "in_progress"): ReportPart => ({ part: name, revision, status, text: "x", template_text: "x" });
const finding = (vulna_id: number, updated_at: string, caption = "") =>
  ({ vulna_id, updated_at, evidences: [{ evidence_id: 5, file_name: "a.png", s3_bucket: "local", s3_key: "a", caption }] }) as Finding;

const base = { formRevision: 3, parts: [part("statement", 1), part("finding:9", 0)], findings: [finding(9, "t1"), finding(10, "t1")] };

describe("versi isi report", () => {
  it("berganti saat form, teks, temuan, atau foto berubah", () => {
    const all = contentVersion(base);
    expect(contentVersion({ ...base })).toBe(all);
    expect(contentVersion({ ...base, formRevision: 4 })).not.toBe(all);
    expect(contentVersion({ ...base, parts: [part("statement", 2), part("finding:9", 0)] })).not.toBe(all);
    expect(contentVersion({ ...base, findings: [finding(9, "t2"), finding(10, "t1")] })).not.toBe(all);
    expect(contentVersion({ ...base, findings: [finding(9, "t1", "Baru"), finding(10, "t1")] })).not.toBe(all);
  });

  it("status bagian tidak tercetak, jadi tidak memicu preview baru", () => {
    expect(contentVersion({ ...base, parts: [part("statement", 1, "finished"), part("finding:9", 0, "finished")] })).toBe(contentVersion(base));
  });

  it("preview satu temuan tidak menunggu temuan lain", () => {
    const one = contentVersion({ ...base, findingId: 9 });
    expect(contentVersion({ ...base, findingId: 9, findings: [finding(9, "t1"), finding(10, "t2")], parts: [part("statement", 7)] })).toBe(one);
    expect(contentVersion({ ...base, findingId: 9, findings: [finding(9, "t2"), finding(10, "t1")] })).not.toBe(one);
    expect(contentVersion({ ...base, findingId: 9, formRevision: 4 })).not.toBe(one); // tanda air, tampilkan foto
  });
});
