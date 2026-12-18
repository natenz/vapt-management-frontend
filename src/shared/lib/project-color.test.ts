import { describe, expect, it } from "vitest";
import { HIDDEN_PROJECT_COLOR, PROJECT_PALETTE_SIZE, projectColor } from "./project-color";

describe("projectColor", () => {
  it("memberi proyek yang sama warna yang sama, di mana pun dipanggil", () => {
    expect(projectColor(12)).toBe(projectColor(12));
    expect(projectColor(12).solid).toBe(projectColor(12).solid);
  });

  it("proyek yang id-nya berurutan tidak berwarna sama, sampai palet habis", () => {
    const solids = Array.from({ length: PROJECT_PALETTE_SIZE }, (_, i) => projectColor(100 + i).solid);
    expect(new Set(solids).size).toBe(PROJECT_PALETTE_SIZE);
  });

  it("warna berulang sesudah palet habis, dan tetap sama bila proyeknya sama", () => {
    expect(projectColor(3 + PROJECT_PALETTE_SIZE)).toBe(projectColor(3));
  });

  it("tiap warna punya versi penuh untuk batang kalender dan versi lembut untuk baris timeline", () => {
    for (let id = 0; id < PROJECT_PALETTE_SIZE; id++) {
      const { solid, tint } = projectColor(id);
      expect(solid).toMatch(/^bg-[a-z]+-500$/);
      expect(tint).toMatch(/\bbg-[a-z]+-100\b/);
      expect(tint).toMatch(/\bborder-[a-z]+-500\b/);
      expect(tint).toMatch(/\bdark:bg-[a-z]+-400\/20\b/);
    }
  });

  it("tidak memakai merah, yang dibaca sebagai bahaya", () => {
    for (let id = 0; id < PROJECT_PALETTE_SIZE; id++) {
      expect(`${projectColor(id).solid} ${projectColor(id).tint}`).not.toMatch(/\b(red|rose)\b|-(red|rose)-/);
    }
  });

  it("id yang tidak wajar tetap menghasilkan warna", () => {
    expect(projectColor(-4).solid).toBeTruthy();
    expect(projectColor(0).solid).toBeTruthy();
    expect(projectColor(2.7).solid).toBe(projectColor(2).solid);
  });
});

describe("HIDDEN_PROJECT_COLOR", () => {
  it("abu-abu netral yang tidak sama dengan warna proyek mana pun", () => {
    const palette = Array.from({ length: PROJECT_PALETTE_SIZE }, (_, i) => projectColor(i).solid);
    expect(palette).not.toContain(HIDDEN_PROJECT_COLOR.solid);
    expect(HIDDEN_PROJECT_COLOR.solid).toMatch(/^bg-/);
  });
});
