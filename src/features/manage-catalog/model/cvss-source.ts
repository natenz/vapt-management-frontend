import type { CatalogVulna, NvdOption, NvdResult } from "@/entities/catalog";
import { normalizeCvssInput, parseCvssScore, parseCvssVector } from "@/shared/lib/cvss";
import { normalizeCveId } from "./catalog-form";

export const optionKey = (o: Pick<NvdOption, "source" | "vector">) => `${o.source}|${o.vector}`;

export type NvdMatch = { source: string; fetchedAt: string | null; key: string };

function readVector(input: string) {
  const text = normalizeCvssInput(input);
  const parsed = text ? parseCvssVector(text) : null;
  return parsed?.ok ? parsed.value : null;
}

/**
 * Sumber NVD yang boleh diklaim isian sekarang, atau `null` (isian manual). Diturunkan dari isian, tidak disimpan:
 * mengubah CVE, vector, atau skor v4.0 menghapus klaim, mengembalikannya memunculkan klaim lagi. Aturannya sama
 * dengan BE, yang menolak `cvss_source` bila vector atau skornya tidak sama dengan penilaian sumber itu.
 */
export function matchNvdSource(
  form: { cve_id: string; cvss_vector: string; cvss_base_score: string },
  { result, stored, picked }: { result?: NvdResult; stored?: CatalogVulna; picked?: string | null },
): NvdMatch | null {
  const cve = normalizeCveId(form.cve_id);
  const current = readVector(form.cvss_vector);
  if (!cve || !current) return null;
  const score = parseCvssScore(form.cvss_base_score);
  const same = (vector: string, published: number) =>
    readVector(vector)?.vector === current.vector && (current.version !== "4.0" || (score.ok && score.value === published));

  const kept =
    stored?.cvss_source && stored.cve_id === cve && stored.cvss_vector && stored.cvss_score != null && same(stored.cvss_vector, stored.cvss_score)
      ? { source: stored.cvss_source, fetchedAt: stored.nvd_fetched_at ?? null }
      : null;
  const fetched = result?.cve_id === cve ? result.options.filter((o) => same(o.vector, o.score)) : [];
  // Dua sumber bisa memberi vector yang sama: yang diklik menang, lalu sumber yang sudah tersimpan.
  const chosen = fetched.find((o) => optionKey(o) === picked) ?? fetched.find((o) => o.source === kept?.source) ?? fetched[0];

  // Sumber yang sama dengan entri tersimpan mempertahankan tanggal ambilnya, seperti yang dilakukan BE.
  if (kept && (!chosen || chosen.source === kept.source)) {
    return { ...kept, key: optionKey(chosen ?? { source: kept.source, vector: current.vector }) };
  }
  return chosen ? { source: chosen.source, fetchedAt: result!.fetched_at, key: optionKey(chosen) } : null;
}
