import { describe, expect, it } from "vitest";
import { assetIdentity, assetMobilePlatform, assetTypeLabel } from "./asset-types";

describe("label dan identitas asset", () => {
  it.each([
    ["web", "Web App"],
    ["api", "API"],
    ["mobile", "Mobile App"],
    ["network", "Network"],
    ["Android", "Mobile App"],
    ["printer", "Tipe tidak dikenal"],
  ])("label %s", (type, label) => {
    expect(assetTypeLabel(type)).toBe(label);
  });
  it("identitas web dan API menggunakan domain, network menggunakan IP", () => {
    expect(
      assetIdentity({ asset_type: "web", domain: "https://portal.test", ip_address: "10.0.0.1" }),
    ).toBe("https://portal.test");
    expect(assetIdentity({ asset_type: "api", domain: "https://api.test/v1" })).toBe(
      "https://api.test/v1",
    );
    expect(
      assetIdentity({ asset_type: "network", domain: "router.test", ip_address: "10.0.0.1" }),
    ).toBe("10.0.0.1");
  });
  it("identitas mobile menampilkan package, platform dan versi", () => {
    expect(
      assetIdentity({
        asset_type: "mobile",
        attributes: { platform: "android", package: "id.test.app", app_version: "1.2" },
      }),
    ).toBe("id.test.app (Android) · v1.2");
    expect(assetIdentity({ asset_type: "mobile", attributes: { platform: "ios" } })).toBe("iOS");
    expect(assetIdentity({ asset_type: "mobile" })).toBe("-");
  });
  it("membaca tipe lama dan mengabaikan atribut bukan teks", () => {
    expect(assetMobilePlatform({ asset_type: "Android" })).toBe("Android");
    expect(assetMobilePlatform({ asset_type: "iOS", attributes: { platform: "android" } })).toBe(
      "Android",
    );
    expect(assetMobilePlatform({ asset_type: "web", attributes: { platform: "android" } })).toBe(
      "",
    );
    expect(
      assetIdentity({
        asset_type: "mobile",
        attributes: { platform: 123, package: {}, app_version: [] },
      }),
    ).toBe("-");
  });
});
