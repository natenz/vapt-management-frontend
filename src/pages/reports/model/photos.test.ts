import { describe, expect, it } from "vitest";
import type { Finding } from "@/entities/finding";
import { orderedPhotos } from "./photos";

const evidence = (evidence_id: number, caption = "") => ({ evidence_id, file_name: `${evidence_id}.png`, s3_bucket: "local", s3_key: String(evidence_id), caption });
const finding = { evidences: [evidence(1), evidence(2, "Dua"), evidence(3)] } as unknown as Finding;
const shown = (photos: { evidence_id: number; caption: string }[]) => orderedPhotos(photos, finding).map((p) => [p.evidence.evidence_id, p.caption]);

describe("orderedPhotos", () => {
  it("mengikuti urutan dan keterangan di isian, bukan yang dari server", () => {
    expect(shown([{ evidence_id: 3, caption: "Baru" }, { evidence_id: 1, caption: "" }, { evidence_id: 2, caption: "Dua" }]))
      .toEqual([[3, "Baru"], [1, ""], [2, "Dua"]]);
  });

  it("melewati foto yang sudah dihapus, dan menaruh foto baru di akhir", () => {
    expect(shown([{ evidence_id: 9, caption: "Hilang" }, { evidence_id: 3, caption: "" }])).toEqual([[3, ""], [1, ""], [2, "Dua"]]);
  });
});
