import { describe, expect, it } from "vitest";
import { buildV31Vector, CVSS_V3_METRICS, cvssBaseScore, cvssRating, parseCvssVector, ratingSeverity, roundUp31 } from "./cvss";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"; // 8.1
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

const parsed = (s: string) => {
  const r = parseCvssVector(s);
  if (!r.ok) throw new Error(`gagal mengurai ${s}: ${r.error}`);
  return r.value;
};

describe("parseCvssVector: bentuk kanonik", () => {
  it.each([
    ["v3.1 sudah kanonik", V31, V31, "3.1"],
    ["v3.1 urutan metrik acak", "CVSS:3.1/A:N/I:H/C:H/S:U/UI:N/PR:L/AC:L/AV:N", V31, "3.1"],
    ["spasi di tepi dibuang", `  ${V31} \n`, V31, "3.1"],
    ["v3.0", "CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", "CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", "3.0"],
    ["metrik opsional X dibuang", `${V31}/E:X/RL:X`, V31, "3.1"],
    ["metrik opsional terisi dijaga", `${V31}/E:P/RL:O`, `${V31}/E:P/RL:O`, "3.1"],
    [
      "v4.0 dari NVD, semua X dibuang",
      `${V40}/E:X/CR:X/IR:X/AR:X/MAV:X/MAC:X/MAT:X/MPR:X/MUI:X/MVC:X/MVI:X/MVA:X/MSC:X/MSI:X/MSA:X/S:X/AU:X/R:X/V:X/RE:X/U:X`,
      V40,
      "4.0",
    ],
  ])("%s", (_name, input, want, version) => {
    const v = parsed(input);
    expect(v.vector).toBe(want);
    expect(v.version).toBe(version);
  });
});

describe("parseCvssVector: menolak vektor yang rusak dengan pesan yang menyebut sumber masalahnya", () => {
  it.each([
    ["kosong", "", "Empty"],
    ["hanya skor", "8.1", "CVSS:"],
    ["tanpa awalan", "AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", "CVSS:"],
    ["versi tidak didukung", "CVSS:2.0/AV:N/AC:L/Au:N/C:P/I:P/A:P", "2.0"],
    ["vektor terpotong", "CVSS:3.1/AV:N", "AC"],
    ["metrik dasar kurang satu", "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H", "A"],
    ["nilai tidak valid", "CVSS:3.1/AV:Z/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", "AV"],
    ["metrik ganda", "CVSS:3.1/AV:N/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", "AV"],
    ["pasangan rusak", "CVSS:3.1/AV/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N", "AV"],
    ["nilai dari versi lain", "CVSS:3.1/AV:N/AC:L/PR:L/UI:P/S:U/C:H/I:H/A:N", "UI"],
    ["v4.0 tanpa AT", "CVSS:4.0/AV:N/AC:L/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N", "AT"],
    ["v4.0 nilai salah", "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:R/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N", "UI"],
  ])("%s", (_name, input, mention) => {
    const r = parseCvssVector(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(mention);
  });
});

describe("cvssBaseScore: sama dengan paket Go (vektor dan skor dari NVD dan CVE yang dikenal)", () => {
  it.each([
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", 10.0], // CVE-2021-44228
    ["CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N", 5.4], // CVE-2025-5628, NVD
    ["CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:U/C:N/I:L/A:N", 3.5], // CVE-2025-5628, CNA VulDB
    [V31, 8.1],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 9.8], // Shellshock, BlueKeep
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N", 7.5], // Heartbleed
    ["CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H", 8.1], // EternalBlue
    ["CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:C/C:H/I:H/A:H", 9.9], // scope berubah, PR:L bobot 0.68
    ["CVSS:3.1/AV:N/AC:L/PR:H/UI:N/S:C/C:H/I:H/A:H", 9.1], // scope berubah, PR:H bobot 0.5
    ["CVSS:3.1/AV:P/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N", 1.6], // skor dasar terendah yang mungkin
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N", 0.0], // tanpa dampak
    ["CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 9.8], // v3.0
    [`${V31}/E:P/RL:O`, 8.1], // metrik temporal tidak mengubah skor dasar
  ])("%s = %f", (vector, score) => {
    expect(cvssBaseScore(parsed(vector))).toBe(score);
  });

  it("v4.0 dihitung, sama dengan skor yang dipublikasikan NVD", () => {
    expect(cvssBaseScore(parsed(V40))).toBe(5.1);
  });
});

// Roundup CVSS v3.1 (lampiran A): selisih di bawah 0,00001 dari kelipatan 0,1 tidak dinaikkan.
describe("roundUp31", () => {
  it.each([
    [4.0, 4.0],
    [4.02, 4.1],
    [4.000001, 4.0],
    [4.00001, 4.1],
    [4.1, 4.1],
    [0, 0],
    [9.9001, 10.0],
    [1.5335, 1.6],
  ])("%f -> %f", (input, want) => {
    expect(roundUp31(input)).toBe(want);
  });
});

describe("cvssRating dan ratingSeverity", () => {
  it.each([
    [0.0, "None"],
    [0.1, "Low"],
    [3.9, "Low"],
    [4.0, "Medium"],
    [6.9, "Medium"],
    [7.0, "High"],
    [8.9, "High"],
    [9.0, "Critical"],
    [10.0, "Critical"],
  ])("%f -> %s", (score, rating) => {
    expect(cvssRating(score)).toBe(rating);
  });

  it("memetakan rating ke severity temuan, None menjadi Informational", () => {
    expect(ratingSeverity("Critical")).toBe("Critical");
    expect(ratingSeverity("High")).toBe("High");
    expect(ratingSeverity("Medium")).toBe("Medium");
    expect(ratingSeverity("Low")).toBe("Low");
    expect(ratingSeverity("None")).toBe("Informational");
  });
});

describe("kalkulator v3.1", () => {
  const all = { AV: "N", AC: "L", PR: "L", UI: "N", S: "U", C: "H", I: "H", A: "N" };

  it("punya 8 metrik dasar berurutan, tiap nilai bernama", () => {
    expect(CVSS_V3_METRICS.map((m) => m.code)).toEqual(["AV", "AC", "PR", "UI", "S", "C", "I", "A"]);
    for (const m of CVSS_V3_METRICS) {
      expect(m.name).not.toBe("");
      expect(m.values.length).toBeGreaterThanOrEqual(2);
      for (const val of m.values) expect(val.name).not.toBe("");
    }
  });

  it("membangun vektor kanonik hanya bila 8 metrik terisi", () => {
    expect(buildV31Vector(all)).toBe(V31);
    expect(buildV31Vector({ ...all, A: "" })).toBeNull();
    const { AV: _omit, ...partial } = all;
    expect(buildV31Vector(partial)).toBeNull();
  });

  it("vektor yang dibangun lolos diurai dan menghasilkan skor", () => {
    expect(cvssBaseScore(parsed(buildV31Vector(all)!))).toBe(8.1);
  });
});
