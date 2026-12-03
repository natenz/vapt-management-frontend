import { expect, it } from "vitest";
import { assetSchema, catalogSchema, findingSchema } from "./schemas";

it("membaca atribut asset tanpa menghapus identitas mobile dan atribut tambahan", () => {
  const attrs = { platform: "android", package: "id.app", app_version: "2", environment: "staging" };
  const schema = assetSchema.pick({ attributes: true });
  expect(schema.parse({ attributes: attrs })).toEqual({ attributes: attrs });
  expect(schema.parse({ attributes: null })).toEqual({ attributes: null });
  expect(schema.parse({})).toEqual({});
});

it("membaca CVSS teks lengkap dan menormalkan angka dari backend lama", () => {
  const schema = findingSchema.pick({ cvss_score: true });
  const cvss = "8.1 — CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";
  expect(schema.parse({ cvss_score: cvss })).toEqual({ cvss_score: cvss });
  expect(schema.parse({ cvss_score: 8.1 })).toEqual({ cvss_score: "8.1" });
  expect(schema.parse({ cvss_score: 0 })).toEqual({ cvss_score: "0" });
  expect(schema.parse({ cvss_score: null })).toEqual({ cvss_score: null });
  expect(schema.parse({ cvss_score: "" })).toEqual({ cvss_score: "" });
  expect(schema.safeParse({ cvss_score: true }).success).toBe(false);
});

const METRIC = { name: "Attack Vector (AV)", value: "Network (N)", description: "Bisa dieksploitasi dari jarak jauh." };
const VECTOR = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";

it("membaca CVSS terstruktur pada temuan, dan tetap membaca respons BE lama tanpa field itu", () => {
  const schema = findingSchema.pick({ cvss_version: true, cvss_vector: true, cvss_base_score: true, cvss_rating: true, cvss_metrics: true });
  const full = { cvss_version: "3.1", cvss_vector: VECTOR, cvss_base_score: 8.1, cvss_rating: "High", cvss_metrics: [METRIC] };
  expect(schema.parse(full)).toEqual(full);
  expect(schema.parse({})).toEqual({});
  const cleared = { cvss_version: null, cvss_vector: null, cvss_base_score: null, cvss_rating: null, cvss_metrics: null };
  expect(schema.parse(cleared)).toEqual(cleared);
  expect(schema.safeParse({ cvss_base_score: "8.1" }).success).toBe(false);
  expect(schema.safeParse({ cvss_metrics: [{ name: "AV" }] }).success).toBe(false);
});

it("membaca CVSS terstruktur pada katalog, skor katalog tetap angka", () => {
  const base = { vulna_id: 1, title: "XSS", severity: "High" };
  const parsed = catalogSchema.parse({ ...base, cvss_score: 8.1, cvss_version: "3.1", cvss_vector: VECTOR, cvss_rating: "High", cvss_metrics: [METRIC] });
  expect(parsed).toMatchObject({ cvss_score: 8.1, cvss_version: "3.1", cvss_vector: VECTOR, cvss_rating: "High", cvss_metrics: [METRIC] });
  const old = catalogSchema.parse({ ...base, cvss_score: 5 });
  expect(old.cvss_score).toBe(5);
  expect(old.cvss_vector).toBeUndefined();
});
