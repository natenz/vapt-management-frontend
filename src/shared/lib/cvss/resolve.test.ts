import { describe, expect, it } from "vitest";
import { parseCvssVector } from "./cvss";
import { normalizeCvssInput, parseCvssScore, resolveCvss, withMetric } from "./resolve";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

describe("normalizeCvssInput", () => {
  it("membuang semua spasi dan baris baru, termasuk di tengah (vektor sering ditempel dari PDF atau chat)", () => {
    expect(normalizeCvssInput("  CVSS:3.1/AV:N\n/AC:L /PR:L\t ")).toBe("CVSS:3.1/AV:N/AC:L/PR:L");
    expect(normalizeCvssInput("")).toBe("");
  });
});

describe("parseCvssScore", () => {
  it.each([
    ["", null],
    ["   ", null],
    ["7.5", 7.5],
    ["7,5", 7.5],
    ["0", 0],
    ["10", 10],
    ["10.0", 10],
    ["7.50", 7.5],
    [" 4.8 ", 4.8],
  ])("%j diterima sebagai %s", (input, want) => {
    expect(parseCvssScore(input)).toEqual({ ok: true, value: want });
  });

  it.each([
    ["10.1", "0"],
    ["-1", "score"],
    ["abc", "score"],
    ["7.55", "one decimal"],
    ["1e1", "score"],
    ["7.5.1", "score"],
  ])("%j ditolak dengan pesan yang menyebut %s", (input, mention) => {
    const r = parseCvssScore(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(mention);
  });
});

describe("withMetric: ganti satu metrik tanpa mengubah sisanya", () => {
  const parse = (s: string) => {
    const r = parseCvssVector(s);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  };

  it("mempertahankan versi dan metrik opsional", () => {
    expect(withMetric(parse(V31), "AV", "A")).toBe("CVSS:3.1/AV:A/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N");
    expect(withMetric(parse(`${V31}/E:P/RL:O`), "C", "L")).toBe("CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:H/A:N/E:P/RL:O");
    expect(withMetric(parse("CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"), "S", "C")).toBe("CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H");
  });

  it("tidak mengubah apa pun untuk nilai yang tidak sah atau vektor v4.0", () => {
    expect(withMetric(parse(V31), "AV", "Z")).toBe(V31);
    expect(withMetric(parse(V31), "ZZ", "N")).toBe(V31);
    expect(withMetric(parse(V40), "AV", "A")).toBe(V40);
  });
});

describe("resolveCvss: dari isian form menjadi satu keadaan", () => {
  it("tidak ada isian", () => {
    expect(resolveCvss("", "")).toEqual({ kind: "none" });
    expect(resolveCvss("  \n", "  ")).toEqual({ kind: "none" });
  });

  it("skor manual tanpa vektor", () => {
    expect(resolveCvss("", "7,5")).toEqual({ kind: "manual", score: 7.5 });
    expect(resolveCvss("", "0")).toEqual({ kind: "manual", score: 0 });
  });

  it("skor manual yang salah", () => {
    expect(resolveCvss("", "abc")).toMatchObject({ kind: "invalid", field: "score" });
    expect(resolveCvss("", "11")).toMatchObject({ kind: "invalid", field: "score" });
  });

  it("vektor v3.x: dikanonikkan, skor isian diabaikan (BE yang menghitung)", () => {
    expect(resolveCvss(` ${V31}\n`, "")).toEqual({ kind: "v3", vector: V31 });
    expect(resolveCvss("CVSS:3.1/A:N/I:H/C:H/S:U/UI:N/PR:L/AC:L/AV:N", "sampah")).toEqual({ kind: "v3", vector: V31 });
    expect(resolveCvss(`${V31}/E:X/RL:O`, "9.9")).toEqual({ kind: "v3", vector: `${V31}/RL:O` });
  });

  it("vektor v4.0 butuh skor dari sumbernya", () => {
    expect(resolveCvss(V40, "5,1")).toEqual({ kind: "v4", vector: V40, score: 5.1 });
    const missing = resolveCvss(V40, "");
    expect(missing).toMatchObject({ kind: "invalid", field: "score" });
    if (missing.kind === "invalid") expect(missing.error).toContain("4.0");
    expect(resolveCvss(V40, "x")).toMatchObject({ kind: "invalid", field: "score" });
  });

  it("vektor rusak menyebut metrik yang bermasalah", () => {
    const r = resolveCvss("CVSS:3.1/AV:N", "");
    expect(r).toMatchObject({ kind: "invalid", field: "vector" });
    if (r.kind === "invalid") expect(r.error).toContain("AC");
  });
});
