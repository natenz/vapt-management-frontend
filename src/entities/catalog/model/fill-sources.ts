import type { CveGuidance } from "@/shared/api/schemas";
import { plainText } from "@/shared/lib/rich-text";

/** Teks temuan dari satu sumber; kosong berarti sumbernya tidak punya. */
export type SourceTexts = { description: string; impact: string; recommendation: string; references: string };

const unique = <T,>(items: T[]) => [...new Set(items)];

type Part = { id: string; description: string; impact: string; recommendation: string; references: string[] };

/** Teks beberapa sumber dikelompokkan per nomor; yang sama persis ditulis sekali dengan semua nomornya. */
function grouped(parts: readonly Part[], field: "impact" | "recommendation"): string {
  const byText = new Map<string, string[]>();
  for (const part of parts) {
    if (part[field]) byText.set(part[field], [...(byText.get(part[field]) ?? []), part.id]);
  }
  return [...byText].map(([text, ids]) => `${ids.join(", ")}:\n${text}`).join("\n\n");
}

function combine(parts: readonly Part[]): SourceTexts {
  const references = unique(parts.flatMap((p) => p.references)).join("\n");
  const only = parts.length === 1 ? parts[0] : undefined;
  if (only) return { description: only.description, impact: only.impact, recommendation: only.recommendation, references };
  return {
    description: parts.filter((p) => p.description).map((p) => `${p.id}: ${p.description}`).join("\n\n"),
    impact: grouped(parts, "impact"),
    recommendation: grouped(parts, "recommendation"),
    references,
  };
}

/** Gabungan beberapa CVE. */
export const combineGuidance = (list: readonly CveGuidance[]): SourceTexts =>
  combine(list.map((g) => ({ ...g, id: g.cve_id })));

type CweText = { cwe_id: number; description?: string; impact?: string; recommendation?: string };

const cwePart = (cwe: CweText): Part => ({
  id: `CWE-${cwe.cwe_id}`,
  description: cwe.description ?? "",
  impact: cwe.impact ?? "",
  recommendation: cwe.recommendation ?? "",
  references: [`https://cwe.mitre.org/data/definitions/${cwe.cwe_id}.html`],
});

/** Gabungan beberapa CWE, bentuknya sama dengan gabungan CVE. */
export const combineCwe = (list: readonly CweText[]): SourceTexts => combine(list.map(cwePart));
export const cweTexts = (cwe: CweText): SourceTexts => combineCwe([cwe]);

/** Semua nomor CWE di isian, tanpa dobel. */
export const cweIds = (value: string): number[] => unique([...value.matchAll(/CWE-(\d+)/gi)].map((m) => Number(m[1])));

/**
 * Pasang teks dari satu sumber. Yang ditimpa hanya kolom kosong atau isian otomatis sebelumnya (`auto`),
 * jadi ketikan sendiri aman walau sumbernya diganti-ganti.
 */
export function applyFill<F extends string>(next: Partial<Record<F, string>>, read: (field: F) => string, write: (field: F, text: string) => void, auto: Map<string, string>) {
  for (const [field, text] of Object.entries(next) as [F, string | undefined][]) {
    if (!text) continue;
    const now = read(field).trim();
    if (now && now !== auto.get(field)?.trim()) continue;
    write(field, text);
    auto.set(field, text);
  }
}

/** Teks sumber sudah ada di isian, juga kalau di isiannya sudah diberi format. */
export const hasSourceText = (value: string, text: string) => plainText(value).includes(plainText(text).trim());

/**
 * Tombol satu kolom: isian kosong atau otomatis diganti; ketikan sendiri tidak ditimpa, teks sumbernya
 * ditambahkan di bawahnya (sekali saja).
 */
export function applyPick<F extends string>(field: F, text: string, read: (field: F) => string, write: (field: F, text: string) => void, auto: Map<string, string>) {
  if (!text) return;
  const now = read(field).trim();
  if (!now || now === auto.get(field)?.trim()) {
    write(field, text);
    auto.set(field, text);
  } else if (!hasSourceText(now, text)) {
    write(field, `${now}\n\n${text}`);
  }
}
