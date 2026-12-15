/**
 * CVSS di sisi FE untuk pratinjau langsung di form: mengurai vektor, menghitung skor v3.0, v3.1, dan v4.0, dan
 * memberi rating. Cermin paket Go `internal/cvss` (BE tetap sumber kebenaran: ia yang menghitung ulang, merapikan
 * vektor, dan menolak yang salah). Tes memakai vektor dan skor yang sama dengan tes Go supaya kedua sisi sepakat.
 *
 * Pada v3.x metrik temporal/environmental tidak ikut dihitung: nilainya diteruskan apa adanya (nilai X dibuang)
 * dan BE yang menilai sah atau tidaknya. Pada v4.0 semuanya ikut dihitung (cvss4.ts), jadi nilainya diperiksa.
 */
import type { Severity } from "@/shared/api/schemas";
import { CVSS_V4_OPTIONAL, cvss4Score } from "./cvss4";

export type CvssVersion = "3.0" | "3.1" | "4.0";
export type CvssRating = "None" | "Low" | "Medium" | "High" | "Critical";

export type CvssMetricDef = {
  code: string;
  name: string;
  values: readonly { code: string; name: string }[];
};

const v = (code: string, name: string) => ({ code, name });
const CIA = [v("H", "High"), v("L", "Low"), v("N", "None")] as const;

/** 8 metrik dasar v3.x, urut seperti di vektor. Dipakai kalkulator dan validasi. */
export const CVSS_V3_METRICS: readonly CvssMetricDef[] = [
  { code: "AV", name: "Attack Vector", values: [v("N", "Network"), v("A", "Adjacent"), v("L", "Local"), v("P", "Physical")] },
  { code: "AC", name: "Attack Complexity", values: [v("L", "Low"), v("H", "High")] },
  { code: "PR", name: "Privileges Required", values: [v("N", "None"), v("L", "Low"), v("H", "High")] },
  { code: "UI", name: "User Interaction", values: [v("N", "None"), v("R", "Required")] },
  { code: "S", name: "Scope", values: [v("U", "Unchanged"), v("C", "Changed")] },
  { code: "C", name: "Confidentiality", values: CIA },
  { code: "I", name: "Integrity", values: CIA },
  { code: "A", name: "Availability", values: CIA },
];

/** 11 metrik dasar v4.0, urut seperti di vektor. Dipakai kalkulator dan validasi. */
export const CVSS_V4_METRICS: readonly CvssMetricDef[] = [
  { code: "AV", name: "Attack Vector", values: [v("N", "Network"), v("A", "Adjacent"), v("L", "Local"), v("P", "Physical")] },
  { code: "AC", name: "Attack Complexity", values: [v("L", "Low"), v("H", "High")] },
  { code: "AT", name: "Attack Requirements", values: [v("N", "None"), v("P", "Present")] },
  { code: "PR", name: "Privileges Required", values: [v("N", "None"), v("L", "Low"), v("H", "High")] },
  { code: "UI", name: "User Interaction", values: [v("N", "None"), v("P", "Passive"), v("A", "Active")] },
  { code: "VC", name: "Vulnerable System Confidentiality", values: CIA },
  { code: "VI", name: "Vulnerable System Integrity", values: CIA },
  { code: "VA", name: "Vulnerable System Availability", values: CIA },
  { code: "SC", name: "Subsequent System Confidentiality", values: CIA },
  { code: "SI", name: "Subsequent System Integrity", values: CIA },
  { code: "SA", name: "Subsequent System Availability", values: CIA },
];

const DEFINITIONS: Record<CvssVersion, readonly CvssMetricDef[]> = { "3.0": CVSS_V3_METRICS, "3.1": CVSS_V3_METRICS, "4.0": CVSS_V4_METRICS };

export type ParsedCvss = {
  version: CvssVersion;
  /** Bentuk kanonik: metrik dasar berurutan, lalu metrik opsional yang terisi. */
  vector: string;
  /** Semua metrik yang terisi (dasar dan opsional), kode -> nilai. */
  metrics: Record<string, string>;
};

export type CvssParseResult = { ok: true; value: ParsedCvss } | { ok: false; error: string };

const fail = (error: string): CvssParseResult => ({ ok: false, error });
const clip = (s: string) => (s.length > 40 ? `${s.slice(0, 40)}…` : s);

/** Mengurai vektor lengkap berawalan `CVSS:<versi>/`. Semua metrik dasar wajib ada dan bernilai sah. */
export function parseCvssVector(input: string): CvssParseResult {
  const text = input.trim();
  if (!text) return fail("Empty vector.");
  const parts = text.split("/");
  const head = parts[0] ?? "";
  if (!head.startsWith("CVSS:")) return fail(`The vector must start with CVSS:3.1/ (or CVSS:3.0/, CVSS:4.0/), not "${clip(head)}".`);
  const version = head.slice("CVSS:".length);
  if (version !== "3.0" && version !== "3.1" && version !== "4.0") {
    return fail(`CVSS version ${clip(version)} is not supported, use 3.0, 3.1, or 4.0.`);
  }
  const base = DEFINITIONS[version];

  const seen = new Map<string, string>();
  for (const pair of parts.slice(1)) {
    const at = pair.indexOf(":");
    const code = at < 0 ? pair : pair.slice(0, at);
    const value = at < 0 ? "" : pair.slice(at + 1);
    if (!code || !value) return fail(`Metric "${clip(pair)}" is not in CODE:VALUE form.`);
    if (seen.has(code)) return fail(`Metric ${clip(code)} appears more than once.`);
    const def = base.find((d) => d.code === code);
    const optional = !def && version === "4.0" ? CVSS_V4_OPTIONAL[code] : undefined;
    if (!def && version === "4.0" && !optional) return fail(`Metric ${clip(code)} is unknown in CVSS ${version}.`);
    if ((def && !def.values.some((x) => x.code === value)) || (optional && !optional.includes(value))) {
      return fail(`Value "${clip(value)}" is not valid for metric ${code} in CVSS ${version}.`);
    }
    seen.set(code, value);
  }

  const missing = base.filter((d) => !seen.has(d.code)).map((d) => d.code);
  if (missing.length > 0) return fail(`Missing base metrics: ${missing.join(", ")}.`);

  const metrics: Record<string, string> = {};
  const baseCodes = new Set(base.map((d) => d.code));
  for (const d of base) metrics[d.code] = seen.get(d.code)!;
  const extras: string[] = [];
  for (const [code, value] of seen) {
    if (baseCodes.has(code) || value === "X") continue;
    metrics[code] = value;
    extras.push(`${code}:${value}`);
  }
  const vector = [`CVSS:${version}`, ...base.map((d) => `${d.code}:${metrics[d.code]}`), ...extras].join("/");
  return { ok: true, value: { version, vector, metrics } };
}

const W_AV: Record<string, number> = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 };
const W_AC: Record<string, number> = { L: 0.77, H: 0.44 };
const W_UI: Record<string, number> = { N: 0.85, R: 0.62 };
const W_CIA: Record<string, number> = { H: 0.56, L: 0.22, N: 0 };
/** Bobot PR bergantung pada scope: [unchanged, changed]. */
const W_PR: Record<string, [number, number]> = { N: [0.85, 0.85], L: [0.62, 0.68], H: [0.27, 0.5] };

/**
 * Fungsi Roundup lampiran A spesifikasi CVSS v3.1: pembulatan ke atas satu desimal yang tahan galat bilangan
 * pecahan (selisih di bawah 0,00001 dari kelipatan 0,1 tidak dinaikkan). Dipakai juga untuk v3.0.
 */
export function roundUp31(x: number): number {
  const n = Math.round(x * 100000);
  if (n % 10000 === 0) return n / 100000;
  return (Math.floor(n / 10000) + 1) / 10;
}

/** Skor vektor: v3.x dari metrik dasar saja, v4.0 dari semua metrik yang ada. */
export function cvssBaseScore(parsed: ParsedCvss): number {
  if (parsed.version === "4.0") return cvss4Score(parsed.metrics);
  const m = parsed.metrics;
  const changed = m.S === "C";
  const iss = 1 - (1 - W_CIA[m.C!]!) * (1 - W_CIA[m.I!]!) * (1 - W_CIA[m.A!]!);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15) : 6.42 * iss;
  const exploitability = 8.22 * W_AV[m.AV!]! * W_AC[m.AC!]! * W_PR[m.PR!]![changed ? 1 : 0] * W_UI[m.UI!]!;
  if (impact <= 0) return 0;
  return roundUp31(Math.min(changed ? 1.08 * (impact + exploitability) : impact + exploitability, 10));
}

/** Tingkat keparahan sesuai tabel di template report. */
export function cvssRating(score: number): CvssRating {
  if (score <= 0) return "None";
  if (score < 4) return "Low";
  if (score < 7) return "Medium";
  if (score < 9) return "High";
  return "Critical";
}

/** Severity temuan yang sepadan dengan rating CVSS; rating None dibaca Informational. */
export function ratingSeverity(rating: CvssRating): Severity {
  return rating === "None" ? "Informational" : rating;
}

/** Membangun vektor v4.0 kanonik dari pilihan kalkulator; `null` selama belum semua 11 metrik terisi. */
export function buildV4Vector(picks: Record<string, string | undefined>): string | null {
  return build("4.0", CVSS_V4_METRICS, picks);
}

function build(version: CvssVersion, definitions: readonly CvssMetricDef[], picks: Record<string, string | undefined>): string | null {
  const parts: string[] = [];
  for (const def of definitions) {
    const value = picks[def.code];
    if (!value || !def.values.some((x) => x.code === value)) return null;
    parts.push(`${def.code}:${value}`);
  }
  return `CVSS:${version}/${parts.join("/")}`;
}

/** Membangun vektor v3.1 kanonik dari pilihan kalkulator; `null` selama belum semua 8 metrik terisi. */
export function buildV31Vector(picks: Record<string, string | undefined>): string | null {
  return build("3.1", CVSS_V3_METRICS, picks);
}
