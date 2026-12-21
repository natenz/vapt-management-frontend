/** Makin kecil makin layak dipakai sebagai label temuan menurut MITRE; tidak dikenal ada di tengah. */
const RANK: Record<string, number> = { allowed: 0, allowed_with_review: 1, discouraged: 3, prohibited: 4 };

/** CWE yang diisikan otomatis saat sebuah CVE dipilih. CVE sering membawa beberapa, termasuk yang terlalu umum. */
export function preferredCwe(cwes: number[], library: { cwe_id: number; mapping?: string }[]): number | undefined {
  const rank = (id: number) => RANK[library.find((r) => r.cwe_id === id)?.mapping ?? ""] ?? 2;
  return [...cwes].sort((a, b) => rank(a) - rank(b))[0];
}
