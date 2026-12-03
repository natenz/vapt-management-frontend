import { expect, it } from "vitest";
import { findingKind } from "./application-finding";

it.each([
  ["web", "application"], [" Web App ", "application"], ["web application", "application"], ["website", "application"],
  ["api", "application"], ["REST API", "application"],
  ["mobile", "mobile"], ["mobile app", "mobile"], ["mobile application", "mobile"], ["Android", "mobile"], [" iOS ", "mobile"],
  ["network", "network"], ["infra", "network"], ["infrastructure", "network"], ["Network/Infra", "network"],
  ["desktop", "other"], ["", "other"], [null, "other"], [undefined, "other"],
])("memilih form finding untuk tipe %s", (type, expected) => {
  expect(findingKind(type)).toBe(expected);
});
