import { describe, expect, it } from "vitest";
import { normalizeAssetType } from "./asset-type";

describe("normalisasi tipe asset", () => {
  it.each([
    ["web", "web"],
    [" Web App ", "web"],
    ["web application", "web"],
    ["website", "web"],
    ["api", "api"],
    ["REST API", "api"],
    ["mobile", "mobile"],
    ["mobile app", "mobile"],
    ["mobile application", "mobile"],
    ["Android", "mobile"],
    ["iOS", "mobile"],
    ["network", "network"],
    ["infra", "network"],
    ["infrastructure", "network"],
    ["network/infra", "network"],
  ])("%s menjadi %s", (input, expected) => expect(normalizeAssetType(input)).toBe(expected));
  it.each([undefined, null, "", "printer"])("tidak menebak tipe tidak dikenal: %s", (input) => {
    expect(normalizeAssetType(input)).toBeUndefined();
  });
});
