import { describe, expect, it } from "vitest";
import { applyFill, applyPick, combineCwe, combineGuidance, cweIds, cweTexts } from "./fill-sources";

const pan = { cve_id: "CVE-2024-3400", cvss_score: 10, description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: ["https://a", "https://shared"] };
const log4j = { cve_id: "CVE-2021-44228", cvss_score: 9, description: "Log4j flaw.", impact: "Remote.", recommendation: "Upgrade log4j.", references: ["https://shared", "https://b"] };

describe("combineGuidance", () => {
  it("satu CVE dipakai apa adanya", () => {
    expect(combineGuidance([pan])).toEqual({ description: "PAN flaw.", impact: "Network.", recommendation: "Upgrade PAN-OS.", references: "https://a\nhttps://shared" });
  });

  it("beberapa CVE dikelompokkan per nomor, termasuk dampaknya; tautan tanpa dobel", () => {
    expect(combineGuidance([log4j, pan])).toEqual({
      description: "CVE-2021-44228: Log4j flaw.\n\nCVE-2024-3400: PAN flaw.",
      impact: "CVE-2021-44228:\nRemote.\n\nCVE-2024-3400:\nNetwork.",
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

  it("isian otomatis yang sudah diberi format dianggap tulisan sendiri", () => {
    const { values, fill } = form({});
    fill({ description: "Dari CVE." });
    values.description = "[b]Dari CVE.[/b]";
    fill({ description: "Dari CWE." });
    expect(values.description).toBe("[b]Dari CVE.[/b]");
  });

  it("sumber yang tidak punya teks tidak mengosongkan isian", () => {
    const { values, fill } = form({});
    fill({ recommendation: "Upgrade." });
    fill({ recommendation: "" });
    expect(values.recommendation).toBe("Upgrade.");
  });
});

describe("beberapa CWE", () => {
  it("membaca semua nomor tanpa dobel", () => {
    expect(cweIds("CWE-89, cwe-79; CWE-89")).toEqual([89, 79]);
    expect(cweIds("SQLi")).toEqual([]);
  });

  it("digabung per nomor, seperti CVE", () => {
    const a = { cwe_id: 502, description: "Deserialize.", impact: "Run code.", recommendation: "Validate." };
    const b = { cwe_id: 917, description: "Expression.", impact: "Run code.", recommendation: "Escape." };
    expect(combineCwe([a])).toEqual(cweTexts(a));
    expect(combineCwe([a, b])).toEqual({
      description: "CWE-502: Deserialize.\n\nCWE-917: Expression.",
      impact: "CWE-502, CWE-917:\nRun code.",
      recommendation: "CWE-502:\nValidate.\n\nCWE-917:\nEscape.",
      references: "https://cwe.mitre.org/data/definitions/502.html\nhttps://cwe.mitre.org/data/definitions/917.html",
    });
  });
});

describe("applyPick (tombol per kolom)", () => {
  it("mengganti isian otomatis, tetapi menambahkan di bawah ketikan sendiri tanpa dobel", () => {
    const values: Record<string, string> = { recommendation: "" };
    const auto = new Map<string, string>();
    const pick = (text: string) => applyPick("recommendation", text, (f) => values[f] ?? "", (f, v) => { values[f] = v; }, auto);
    pick("Dari CVE.");
    pick("Dari CWE.");
    expect(values.recommendation).toBe("Dari CWE.");
    values.recommendation = "Saran saya.";
    pick("Dari CVE.");
    pick("Dari CVE.");
    expect(values.recommendation).toBe("Saran saya.\n\nDari CVE.");
  });

  it("format di isian tidak membuat teks yang sama ditambahkan lagi, dan tetap utuh saat teks lain ditambahkan", () => {
    const values: Record<string, string> = { recommendation: "[i]Saran[/i] saya.\n\n[b]Upgrade[/b] log4j." };
    const pick = (text: string) => applyPick("recommendation", text, (f) => values[f] ?? "", (f, v) => { values[f] = v; }, new Map());
    pick("Upgrade log4j.");
    expect(values.recommendation).toBe("[i]Saran[/i] saya.\n\n[b]Upgrade[/b] log4j.");
    pick("Dari CWE.");
    expect(values.recommendation).toBe("[i]Saran[/i] saya.\n\n[b]Upgrade[/b] log4j.\n\nDari CWE.");
  });
});
