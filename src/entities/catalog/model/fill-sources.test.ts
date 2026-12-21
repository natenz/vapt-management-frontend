import { describe, expect, it } from "vitest";
import { applyFill, combineGuidance, cweTexts } from "./fill-sources";

const pan = { cve_id: "CVE-2024-3400", cvss_score: 10, description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: ["https://a", "https://shared"] };
const log4j = { cve_id: "CVE-2021-44228", cvss_score: 9, description: "Log4j flaw.", impact: "Remote.", recommendation: "Upgrade log4j.", references: ["https://shared", "https://b"] };

describe("combineGuidance", () => {
  it("satu CVE dipakai apa adanya", () => {
    expect(combineGuidance([pan])).toEqual({ description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: "https://a\nhttps://shared" });
  });

  it("beberapa CVE dikelompokkan per nomor; dampak dari skor tertinggi, tautan tanpa dobel", () => {
    expect(combineGuidance([log4j, pan])).toEqual({
      description: "CVE-2021-44228: Log4j flaw.\n\nCVE-2024-3400: PAN flaw.",
      impact: "Most severe (CVE-2024-3400): Network.",
      recommendation: "CVE-2021-44228:\nUpgrade log4j.\n\nCVE-2024-3400:\nUpgrade PAN-OS.",
      references: "https://shared\nhttps://b\nhttps://a",
    });
  });

  it("saran yang sama persis digabung satu kali", () => {
    const other = { ...log4j, cve_id: "CVE-2021-45046" };
    expect(combineGuidance([log4j, other]).recommendation).toBe("CVE-2021-44228, CVE-2021-45046:\nUpgrade log4j.");
  });
});

describe("cweTexts", () => {
  it("mengambil teks CWE beserta tautannya", () => {
    expect(cweTexts({ cwe_id: 89, description: "SQL.", impact: "Data.", recommendation: "Parameterize." })).toEqual({
      description: "SQL.", impact: "Data.", recommendation: "Parameterize.", references: "https://cwe.mitre.org/data/definitions/89.html",
    });
  });
});

describe("applyFill", () => {
  const form = (start: Record<string, string>) => {
    const values = { ...start };
    const auto = new Map<string, string>();
    const fill = (next: Record<string, string>) => applyFill(next, (f) => values[f] ?? "", (f, v) => { values[f] = v; }, auto);
    return { values, fill };
  };

  it("mengisi yang kosong, mengganti isian otomatis, dan membiarkan ketikan sendiri", () => {
    const { values, fill } = form({ description: "", impact: "Ketikan saya." });
    fill({ description: "Dari CVE.", impact: "Dari CVE." });
    expect(values).toEqual({ description: "Dari CVE.", impact: "Ketikan saya." });
    fill({ description: "Dari CWE.", impact: "Dari CWE." });
    expect(values).toEqual({ description: "Dari CWE.", impact: "Ketikan saya." });
    values.description = "Dari CWE. Saya tambah.";
    fill({ description: "Dari CVE." });
    expect(values.description).toBe("Dari CWE. Saya tambah.");
  });

  it("sumber yang tidak punya teks tidak mengosongkan isian", () => {
    const { values, fill } = form({});
    fill({ recommendation: "Upgrade." });
    fill({ recommendation: "" });
    expect(values.recommendation).toBe("Upgrade.");
  });
});
