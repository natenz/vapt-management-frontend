import { describe, expect, it } from "vitest";
import { cvssFormValuesOf, toFindingCvssPayload, toFindingCvssUpdate } from "./cvss-payload";
import type { Finding } from "./types";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"; // 8.1
const V31_SHUFFLED = "CVSS:3.1/A:N/I:H/C:H/S:U/UI:N/PR:L/AC:L/AV:N";
const V31_OTHER = "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"; // 9.8
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";
const form = (cvss_vector: string, cvss_base_score = "") => ({ cvss_vector, cvss_base_score });

describe("toFindingCvssPayload (buat temuan)", () => {
  it("tanpa CVSS tidak mengirim apa pun", () => {
    expect(toFindingCvssPayload(form("", ""))).toEqual({});
  });
  it("skor manual tanpa vektor", () => {
    expect(toFindingCvssPayload(form("", "7,5"))).toEqual({ cvss_base_score: 7.5 });
    expect(toFindingCvssPayload(form("", "0"))).toEqual({ cvss_base_score: 0 });
  });
  it("vektor v3.x: hanya vektor kanonik, skor dihitung BE", () => {
    expect(toFindingCvssPayload(form(V31_SHUFFLED, "1"))).toEqual({ cvss_vector: V31 });
  });
  it("vektor v4.0: vektor dan skor", () => {
    expect(toFindingCvssPayload(form(V40, "5,1"))).toEqual({ cvss_vector: V40, cvss_base_score: 5.1 });
  });
  it("tidak pernah mengirim cvss_score teks lama", () => {
    for (const v of [form("", ""), form("", "5"), form(V31), form(V40, "5")]) {
      expect(toFindingCvssPayload(v)).not.toHaveProperty("cvss_score");
    }
  });
});

describe("toFindingCvssUpdate (edit temuan): hanya kirim bila CVSS berubah, selalu keadaan lengkap", () => {
  const cases: [string, ReturnType<typeof form>, ReturnType<typeof form>, object][] = [
    ["tidak berubah, vektor v3.x (skor hitungan BE tidak dihitung sebagai perubahan)", form(V31, "8.1"), form(V31, "8.1"), {}],
    ["vektor sama tetapi urutan metrik diacak", form(V31, "8.1"), form(V31_SHUFFLED, "8.1"), {}],
    ["tidak berubah, baris lama dengan skor tanpa vektor", form("", "10"), form("", "10"), {}],
    ["tidak berubah, tanpa CVSS", form("", ""), form("", ""), {}],
    ["tidak berubah, v4.0", form(V40, "5.1"), form(V40, "5.1"), {}],
    ["tidak berubah, skor ditulis dengan koma", form("", "7.5"), form("", "7,5"), {}],
    ["dari tanpa CVSS ke vektor v3.x", form("", ""), form(V31), { cvss_vector: V31 }],
    ["ganti vektor v3.x", form(V31, "8.1"), form(V31_OTHER, "8.1"), { cvss_vector: V31_OTHER }],
    ["kosongkan semuanya", form(V31, "8.1"), form("", ""), { cvss_vector: "" }],
    ["kosongkan skor manual", form("", "7.5"), form("", ""), { cvss_vector: "" }],
    ["dari vektor ke skor manual", form(V31, "8.1"), form("", "7.5"), { cvss_vector: "", cvss_base_score: 7.5 }],
    ["dari skor manual ke vektor v3.x", form("", "7.5"), form(V31, "7.5"), { cvss_vector: V31 }],
    ["v4.0 baru dengan skor", form("", ""), form(V40, "9.3"), { cvss_vector: V40, cvss_base_score: 9.3 }],
    ["v4.0 hanya ganti skor: vektor tetap ikut dikirim agar tidak terhapus", form(V40, "5.1"), form(V40, "9.3"), { cvss_vector: V40, cvss_base_score: 9.3 }],
    ["baris lama tanpa vektor, hanya skor diganti", form("", "10"), form("", "9"), { cvss_vector: "", cvss_base_score: 9 }],
  ];
  it.each(cases)("%s", (_name, initial, current, want) => {
    expect(toFindingCvssUpdate(current, initial)).toEqual(want);
  });

  it("isian yang rusak tidak menghasilkan payload (validasi form yang menolaknya)", () => {
    expect(toFindingCvssUpdate(form("CVSS:3.1/AV:N", ""), form("", ""))).toEqual({});
  });
});

describe("cvssFormValuesOf: isian awal dari temuan tersimpan", () => {
  const base = { vulna_id: 1 } as Finding;
  it("membaca field terstruktur", () => {
    expect(cvssFormValuesOf({ ...base, cvss_vector: V31, cvss_base_score: 8.1 })).toEqual({ cvss_vector: V31, cvss_base_score: "8.1" });
    expect(cvssFormValuesOf({ ...base, cvss_vector: null, cvss_base_score: 0 })).toEqual({ cvss_vector: "", cvss_base_score: "0" });
  });
  it("temuan tanpa CVSS atau dari BE lama menjadi isian kosong", () => {
    expect(cvssFormValuesOf(base)).toEqual({ cvss_vector: "", cvss_base_score: "" });
    expect(cvssFormValuesOf({ ...base, cvss_vector: null, cvss_base_score: null })).toEqual({ cvss_vector: "", cvss_base_score: "" });
  });
});
