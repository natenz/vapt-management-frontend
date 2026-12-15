import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Tailwind v4 memberi tombol kursor panah. jsdom tidak memuat CSS ini, jadi aturannya dijaga lewat teksnya
// dan dicek di browser (getComputedStyle) saat mengubahnya.
const css = readFileSync("src/styles/base.css", "utf8");

describe("kursor kontrol yang bisa diklik", () => {
  it("tombol dan kontrol berperan tombol memakai tangan, kecuali yang nonaktif", () => {
    const rule = css.match(/([^{}]*)\{\s*cursor:\s*pointer;?\s*\}/)?.[1] ?? "";
    expect(rule).toContain("button:not(:disabled)");
    expect(rule).toContain('[role="button"]:not([aria-disabled="true"])');
    for (const role of ["tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option"]) {
      expect(rule, role).toContain(`[role="${role}"]`);
    }
  });

  it("kontrol yang nonaktif tidak mendapat tangan, tapi tanda dilarang", () => {
    const rule = css.match(/([^{}]*)\{\s*cursor:\s*pointer;?\s*\}/)?.[1] ?? "";
    const selectors = rule.split(",").map((x) => x.trim()).filter((x) => x && !x.startsWith("/*") && !x.includes("*/"));
    expect(selectors.length).toBeGreaterThan(3);
    // Setiap selektor tangan harus mengecualikan yang nonaktif.
    for (const selector of selectors) expect(selector, selector).toMatch(/:not\(:disabled\)$|:not\(\[aria-disabled="true"\]\)$/);
    expect(css).toMatch(/button:disabled,\s*\[aria-disabled="true"\]\s*\{\s*cursor:\s*not-allowed/);
  });
});
