import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/shared/ui/svar-gantt/svar-gantt.css", "utf8");

/** Isi aturan CSS untuk satu selektor (tanpa komentar), atau null bila tidak ada. */
function rule(selector: string): string | null {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&");
  return new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(stripped)?.[1] ?? null;
}

describe("akhir pekan dan hari libur di Gantt", () => {
  it("berwarna merah muda dari token error, bukan abu-abu info", () => {
    const body = rule(".vapt-gantt .vapt-gantt-weekend");
    expect(body).toContain("var(--color-error)");
    expect(body).not.toContain("info-bg");
  });

  it("selnya di lapisan libur SVAR diberi posisi dan tinggi penuh, kalau tidak hanya header yang terarsir", () => {
    // SVAR hanya mengisi lebar dan posisi kiri sel itu; tanpa tinggi sel setinggi nol dan tidak terlihat.
    const cell = rule(".vapt-gantt .wx-gantt-holidays > .vapt-gantt-weekend");
    expect(cell).toMatch(/position:\s*absolute/);
    expect(cell).toMatch(/top:\s*0/);
    expect(cell).toMatch(/height:\s*100%/);
  });
});
