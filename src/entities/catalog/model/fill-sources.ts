import type { CveGuidance } from "@/shared/api/schemas";

/** Teks temuan dari satu sumber; kosong berarti sumbernya tidak punya. */
export type SourceTexts = { description: string; impact: string; recommendation: string; references: string };

const unique = (items: string[]) => [...new Set(items)];

/** Gabungan beberapa CVE: teks dikelompokkan per nomor, dampak dari skor tertinggi, tautan tanpa dobel. */
export function combineGuidance(list: readonly CveGuidance[]): SourceTexts {
  const references = unique(list.flatMap((g) => g.references)).join("\n");
  const only = list.length === 1 ? list[0] : undefined;
  if (only) return { description: only.description, impact: only.impact, recommendation: only.recommendation, references };

  const byRecommendation = new Map<string, string[]>();
  for (const g of list) {
    if (g.recommendation) byRecommendation.set(g.recommendation, [...(byRecommendation.get(g.recommendation) ?? []), g.cve_id]);
  }
  const worst = [...list].filter((g) => g.impact).sort((a, b) => (b.cvss_score ?? 0) - (a.cvss_score ?? 0))[0];
  return {
    description: list.filter((g) => g.description).map((g) => `${g.cve_id}: ${g.description}`).join("\n\n"),
    impact: worst ? `Most severe (${worst.cve_id}): ${worst.impact}` : "",
    recommendation: [...byRecommendation].map(([text, ids]) => `${ids.join(", ")}:\n${text}`).join("\n\n"),
    references,
  };
}

export function cweTexts(cwe: { cwe_id: number; description?: string; impact?: string; recommendation?: string }): SourceTexts {
  return {
    description: cwe.description ?? "",
    impact: cwe.impact ?? "",
    recommendation: cwe.recommendation ?? "",
    references: `https://cwe.mitre.org/data/definitions/${cwe.cwe_id}.html`,
  };
}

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
