import { describe, expect, it } from "vitest";
import { checkEvidenceFiles, MAX_EVIDENCE_PHOTOS } from "./evidence-rules";

const png = (name = "a.png", size = 1024) => new File([new Uint8Array(size)], name, { type: "image/png" });

describe("aturan foto evidence", () => {
  it("batasnya lima foto per temuan, dihitung bersama yang sudah ada", () => {
    expect(MAX_EVIDENCE_PHOTOS).toBe(5);
    expect(checkEvidenceFiles(0, [png(), png(), png(), png(), png()])).toBeNull();
    expect(checkEvidenceFiles(3, [png(), png()])).toBeNull();
    expect(checkEvidenceFiles(3, [png(), png(), png()])).toEqual({ code: "too_many" });
    expect(checkEvidenceFiles(5, [png()])).toEqual({ code: "too_many" });
  });

  it("hanya PNG atau JPEG, paling besar 5 MB per foto; yang salah disebut namanya", () => {
    expect(checkEvidenceFiles(0, [new File(["x"], "b.jpg", { type: "image/jpeg" })])).toBeNull();
    expect(checkEvidenceFiles(0, [png("ok.png"), new File(["pdf"], "dokumen.pdf", { type: "application/pdf" })])).toEqual({ code: "invalid", name: "dokumen.pdf" });
    expect(checkEvidenceFiles(0, [png("besar.png", 5 * 1024 * 1024 + 1)])).toEqual({ code: "invalid", name: "besar.png" });
    expect(checkEvidenceFiles(0, [png("pas.png", 5 * 1024 * 1024)])).toBeNull();
  });
});
