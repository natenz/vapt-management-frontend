import { useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { CATALOG_TYPE_LABEL, catalogCves, catalogCvssOrigin, catalogTypes, listCwes, type CatalogVulna } from "@/entities/catalog";
import { SeverityBadge } from "@/entities/finding";
import { cvssRating } from "@/shared/lib/cvss";
import { toSeverityKey } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

type Props = { entry: CatalogVulna; onClose: () => void; onEdit?: () => void };

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="text-caption text-ink-muted">{title}</h3>
      <div className="mt-1 whitespace-pre-line break-words text-body-sm text-ink-secondary">{children}</div>
    </section>
  );
}

/** Baca satu entri katalog selengkapnya; mengubahnya tetap lewat tombol Edit. */
export function CatalogDetailDialog({ entry, onClose, onEdit }: Props) {
  const [, setSearchParams] = useSearchParams();
  const cwes = useQuery({ queryKey: ["cwes"], queryFn: listCwes, retry: false, staleTime: 5 * 60_000 });
  const names = new Map((cwes.data ?? []).map((r) => [r.cwe_id, r.name]));
  const cweIds = [...new Set([...(entry.cwe ?? "").matchAll(/CWE-(\d+)/gi)].map((m) => Number(m[1])))];
  const kinds = catalogTypes(entry);
  const cves = catalogCves(entry);
  const score = entry.cvss_score;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent size="lg" className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{entry.title}</DialogTitle>
          <DialogDescription>Catalog entry. Findings keep their own copy of this text.</DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={toSeverityKey(entry.severity)} />
            {(kinds.length ? kinds.map((k) => CATALOG_TYPE_LABEL[k]) : ["All types"]).map((label) => (
              <span key={label} className="rounded-sm bg-surface-subtle px-2 py-0.5 text-caption text-ink-secondary">{label}</span>
            ))}
          </div>
          <Part title="CWE">
            {cweIds.length === 0 ? (entry.cwe || "-") : (
              <ul className="flex flex-col items-start gap-1">
                {cweIds.map((n) => (
                  <li key={n}>
                    <button type="button" className="rounded-xs text-left text-brand focus-ring hover:underline" onClick={() => { onClose(); setSearchParams({ section: "cwe", cwe: String(n) }); }}>
                      {names.has(n) ? `CWE-${n} · ${names.get(n)}` : `CWE-${n}`}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Part>
          <Part title="CVE">
            {cves.length === 0 ? "No CVE" : (
              <ul className="flex flex-col gap-2">
                {cves.map((c) => (
                  <li key={c.cve_id}>
                    <span className="flex flex-wrap items-center gap-2">
                      <a className="font-medium text-brand focus-ring" href={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(c.cve_id)}`} target="_blank" rel="noreferrer">{c.cve_id}</a>
                      {c.severity ? <SeverityBadge severity={toSeverityKey(c.severity)} count={c.cvss_score ?? undefined} /> : null}
                    </span>
                    {c.description ? <span className="mt-1 line-clamp-2">{c.description}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Part>
          <Part title="CVSS">
            {score == null ? "-" : `${score.toFixed(1)} · ${entry.cvss_rating ?? cvssRating(score)} · ${catalogCvssOrigin(entry)}`}
            {entry.cvss_vector ? <span className="mt-0.5 block font-mono text-caption break-all">{entry.cvss_vector}</span> : null}
          </Part>
          <Part title="Description">{entry.description || "-"}</Part>
          <Part title="Impact">{entry.impact || "-"}</Part>
          <Part title="Recommendation">{entry.remediation_recommendation || "-"}</Part>
          <Part title="References">{entry.references || "-"}</Part>
        </div>
        <DialogFooter>
          <Button type="button" variant="quiet" onClick={onClose}>Close</Button>
          {onEdit ? <Button type="button" variant="outline" leadingIcon={<Pencil />} onClick={onEdit}>Edit</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
