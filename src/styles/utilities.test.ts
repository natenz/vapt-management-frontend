import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// jsdom tidak memuat CSS ini, jadi warna SummaryTile dijaga lewat teks CSS-nya. Teks tile selalu putih,
// sehingga isiannya harus gelap dan sama di tema terang maupun gelap.
const utilities = readFileSync("src/styles/utilities.css", "utf8");
const tokens = readFileSync("src/styles/tokens.css", "utf8");
const component = readFileSync("src/shared/ui/summary-tile.tsx", "utf8");

/** Nilai `--color-*` di dalam satu blok tokens.css. */
function colorsIn(selector: string): Record<string, string> {
  const start = tokens.indexOf(`\n${selector} {`);
  const body = tokens.slice(start, tokens.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]));
}

const light = colorsIn("@theme");
const dark = { ...light, ...colorsIn('[data-theme="dark"]') };

function luminance(color: string): number {
  const channels = color.match(/[0-9a-f]{2}/gi)!.map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
};

/** Token warna yang dipakai satu resep gradient. */
function fillsOf(utility: string): string[] {
  const start = utilities.indexOf(`@utility ${utility} {`);
  const body = utilities.slice(start, utilities.indexOf("\n}", start));
  return [...body.matchAll(/var\(--color-([\w-]+)\)/g)].map((m) => m[1]!);
}

const tiles = [...new Set(component.match(/gradient-[a-z-]+-tile/g))];

describe("isian SummaryTile", () => {
  it("mencakup lima isian", () => {
    expect(tiles).toHaveLength(5);
  });

  it.each(tiles)("%s: warnanya sama di tema terang dan gelap, kecuali charcoal yang hanya naik selangkah", (tile) => {
    const fills = fillsOf(tile);
    expect(fills).toHaveLength(2);
    if (tile === "gradient-charcoal-tile") return;
    for (const fill of fills) expect(light[fill], fill).toBe(dark[fill]);
  });

  it.each(tiles)("%s: teks putih terbaca di kedua tema", (tile) => {
    for (const theme of [light, dark]) {
      for (const fill of fillsOf(tile)) {
        for (const ink of ["ink-inverse", "ink-inverse-muted"]) {
          expect(contrast(theme[ink]!, theme[fill]!), `${ink} di atas ${fill} ${theme[fill]}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
