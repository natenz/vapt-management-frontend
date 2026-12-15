import { describe, expect, it } from "vitest";
import { cvssBaseScore, parseCvssVector } from "./cvss";
import samples from "./testdata/v4-samples.txt?raw";

// Daftar pembanding dibuat dengan menjalankan kode resmi FIRST (cvss-v4-calculator c5b0d409); paket Go memakai
// daftar yang sama.
const score = (vector: string) => {
  const parsed = parseCvssVector(vector);
  if (!parsed.ok) throw new Error(`${vector}: ${parsed.error}`);
  return cvssBaseScore(parsed.value).toFixed(1);
};

const BASE: [string, string][] = [
  ["AV", "NALP"], ["AC", "LH"], ["AT", "NP"], ["PR", "NLH"], ["UI", "NPA"], ["VC", "HLN"],
  ["VI", "HLN"], ["VA", "HLN"], ["SC", "HLN"], ["SI", "HLN"], ["SA", "HLN"],
];

describe("skor CVSS 4.0 sama dengan kalkulator FIRST", () => {
  it("semua 104.976 vektor dasar", async () => {
    const scores: string[] = [];
    const walk = (i: number, vector: string) => {
      if (i === BASE.length) return void scores.push(score(vector));
      const [code, values] = BASE[i]!;
      for (const value of values) walk(i + 1, `${vector}/${code}:${value}`);
    };
    walk(0, "CVSS:4.0");

    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(scores.join(",")));
    const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(scores).toHaveLength(104976);
    expect(hex).toBe("cc6d403f2e6b89abd6997c0ea6f902cfa80d39cfafb8ee63e62e11434f76e016");
  }, 60_000);

  it("600 contoh dengan metrik threat, environmental, dan supplemental", () => {
    const pairs = samples.trim().split("\n").map((line) => line.trim().split(" ") as [string, string]);
    expect(pairs).toHaveLength(600);
    const wrong = pairs.filter(([vector, expected]) => score(vector) !== expected);
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});
