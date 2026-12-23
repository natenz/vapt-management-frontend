import { expect, it } from "vitest";
import { isNetworkAsset, NETWORK_TEXT_FIELDS, networkFindingSchema } from "./network-finding";

it.each([
  ["network", true], [" Infra ", true], ["infrastructure", true], ["NETWORK/INFRA", true],
  ["web", false], ["api", false], ["mobile", false], ["Android", false], ["desktop", false], [null, false],
])("mengenali asset jaringan %s", (type, expected) => {
  expect(isNetworkAsset(type)).toBe(expected);
});

// Kotak teks berformat tidak membatasi ketikan, jadi pesan inilah yang dibaca penulisnya.
it.each(NETWORK_TEXT_FIELDS)("batas panjang %s menyebut nama isian dan batasnya", (key, label, max) => {
  expect(networkFindingSchema.safeParse({ [key]: "x".repeat(max) }).success).toBe(true);
  expect(networkFindingSchema.safeParse({ [key]: "x".repeat(max + 1) }).error?.issues[0]?.message).toBe(`${label} can be at most ${max} characters`);
});
