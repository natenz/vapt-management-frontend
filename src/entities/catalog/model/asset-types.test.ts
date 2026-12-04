import { describe, expect, it } from "vitest";
import { catalogAppliesTo, catalogTypes } from "./asset-types";

describe("tipe asset entri katalog", () => {
  it("urutannya tetap dan nilai asing diabaikan", () => {
    expect(catalogTypes({ asset_types: ["mobile", "web", "iot"] })).toEqual(["web", "mobile"]);
    expect(catalogTypes({})).toEqual([]);
    expect(catalogTypes({ asset_types: null })).toEqual([]);
  });

  it("entri tanpa tipe berlaku untuk semua asset", () => {
    expect(catalogAppliesTo({ asset_types: [] }, "network")).toBe(true);
  });

  it("entri bertipe hanya untuk asset yang sama, termasuk ejaan lama", () => {
    const web = { asset_types: ["web", "api"] };
    expect(catalogAppliesTo(web, "Web App")).toBe(true);
    expect(catalogAppliesTo(web, "mobile")).toBe(false);
  });

  it("asset yang tipenya tidak dikenal atau belum dipilih tidak disaring, sama dengan BE", () => {
    expect(catalogAppliesTo({ asset_types: ["web"] }, "desktop")).toBe(true);
    expect(catalogAppliesTo({ asset_types: ["web"] }, undefined)).toBe(true);
  });
});
