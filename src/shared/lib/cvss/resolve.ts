/**
 * Dari isian form (teks vektor dan teks skor) menjadi satu keadaan yang jelas, memakai aturan input BE:
 * vektor (v3.x atau v4.0) -> skornya dihitung dari vektor; tanpa vektor -> skor manual.
 * Dipakai form temuan, edit temuan, dan katalog supaya ketiganya memetakan isian dengan cara yang sama.
 */
import { CVSS_V3_METRICS, CVSS_V4_METRICS, parseCvssVector, type ParsedCvss } from "./cvss";

/** Vektor sering ditempel dari PDF, chat, atau tabel: buang semua spasi dan baris baru. Huruf besar-kecil dibiarkan. */
export function normalizeCvssInput(input: string): string {
  return input.replace(/\s+/g, "");
}

export type CvssScoreParse = { ok: true; value: number | null } | { ok: false; error: string };

const SCORE_FORMAT = /^\d+(?:[.,]\d+)?$/;

/** Skor yang diketik pengguna: 0 sampai 10, koma atau titik desimal, maksimal satu angka di belakangnya. "" = belum diisi. */
export function parseCvssScore(input: string): CvssScoreParse {
  const text = input.trim();
  if (!text) return { ok: true, value: null };
  if (!SCORE_FORMAT.test(text)) return { ok: false, error: "Enter a score from 0 to 10, e.g. 7.5." };
  const n = Number(text.replace(",", "."));
  if (n > 10) return { ok: false, error: "The score must be between 0 and 10." };
  if (Math.abs(n * 10 - Math.round(n * 10)) > 1e-9) return { ok: false, error: "The score can have at most one decimal." };
  return { ok: true, value: Math.round(n * 10) / 10 };
}

/**
 * Mengganti satu metrik dasar pada vektor yang sah dan mempertahankan versi serta metrik opsionalnya.
 * Kode yang tidak dikenal atau nilai yang tidak sah dibiarkan apa adanya.
 */
export function withMetric(parsed: ParsedCvss, code: string, value: string): string {
  const metrics = parsed.version === "4.0" ? CVSS_V4_METRICS : CVSS_V3_METRICS;
  const def = metrics.find((d) => d.code === code);
  if (!def || !def.values.some((x) => x.code === value)) return parsed.vector;
  const extras = parsed.vector.split("/").slice(1 + metrics.length);
  const base = metrics.map((d) => `${d.code}:${d.code === code ? value : parsed.metrics[d.code]}`);
  return [`CVSS:${parsed.version}`, ...base, ...extras].join("/");
}

export type CvssResolution =
  | { kind: "none" }
  | { kind: "manual"; score: number }
  | { kind: "vector"; vector: string }
  | { kind: "invalid"; field: "vector" | "score"; error: string };

export function resolveCvss(vectorInput: string, scoreInput: string): CvssResolution {
  const vector = normalizeCvssInput(vectorInput);
  const score = parseCvssScore(scoreInput);
  if (!vector) {
    if (!score.ok) return { kind: "invalid", field: "score", error: score.error };
    return score.value === null ? { kind: "none" } : { kind: "manual", score: score.value };
  }
  const parsed = parseCvssVector(vector);
  if (!parsed.ok) return { kind: "invalid", field: "vector", error: parsed.error };
  return { kind: "vector", vector: parsed.value.vector };
}
