import { cvssRating } from "@/shared/lib/cvss";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import type { Finding } from "../model/types";

/**
 * CVSS lengkap satu temuan: versi, skor, rating, vector, dan tabel penjelasan tiap metrik dari BE. Temuan lama yang
 * vektornya tidak terbaca menampilkan teks lamanya sebagai petunjuk. Tidak merender apa pun bila CVSS kosong.
 */
export function CvssDetails({ finding: f }: { finding: Finding }) {
  const score = f.cvss_base_score;
  const legacy = f.cvss_score?.trim() ?? "";
  if (score == null && !f.cvss_vector && !legacy) return null;
  const rating = f.cvss_rating ?? (score != null ? cvssRating(score) : null);
  const metrics = f.cvss_metrics ?? [];
  // Teks lama yang hanya berupa angka sudah terwakili skornya; yang lain (vektor terpotong, catatan) masih berguna.
  const showLegacy = !f.cvss_vector && legacy !== "" && /[^0-9.,\s]/.test(legacy);

  return (
    <section aria-label="CVSS" className="flex w-full min-w-0 flex-col gap-2 rounded-sm border border-border p-4 text-body-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-caption text-ink-muted">{f.cvss_version ? `CVSS v${f.cvss_version}` : "CVSS"}</span>
        {score != null ? <span className="text-title-sm text-ink tabular">{rating ? `${score.toFixed(1)} (${rating})` : score.toFixed(1)}</span> : null}
      </div>
      {f.cvss_vector ? <code className="block break-all text-caption text-ink-secondary">{f.cvss_vector}</code> : null}
      {showLegacy ? <p className="break-words text-caption text-ink-muted">{legacy}</p> : null}
      {metrics.length > 0 ? (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Metric</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Explanation</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {metrics.map((m) => (
                <TableRow key={m.name}>
                  <TableCell>{m.name}</TableCell>
                  <TableCell>{m.value}</TableCell>
                  <TableCell className="whitespace-normal">{m.description}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  );
}
