import { expect, it } from "vitest";
import { isNetworkAsset } from "./network-finding";

it.each([
  ["network", true], [" Infra ", true], ["infrastructure", true], ["NETWORK/INFRA", true],
  ["web", false], ["api", false], ["mobile", false], ["Android", false], ["desktop", false], [null, false],
])("mengenali asset jaringan %s", (type, expected) => {
  expect(isNetworkAsset(type)).toBe(expected);
});
