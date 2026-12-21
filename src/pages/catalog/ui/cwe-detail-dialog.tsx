import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { getCwe } from "@/entities/catalog";
import { SeverityBadge } from "@/entities/finding";
import { toSeverityKey } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { MappingBadge } from "./cwe-mapping";

type Props = { cweId: number; onClose: () => void; canAdd: boolean; onAddToCatalog: (cwe: string) => void };

function Text({ title, value }: { title: string; value: string }) {
  if (!value) return null;
  return (
    <section>
      <h3 className="text-caption text-ink-muted">{title}</h3>
      <p className="mt-1 whitespace-pre-line text-body-sm text-ink-secondary">{value}</p>
    </section>
  );
}

/** Detail satu CWE, termasuk jalan balik ke CVE dan entri katalog yang menyebutnya. */
export function CweDetailDialog({ cweId, onClose, canAdd, onAddToCatalog }: Props) {
  const cwe = useQuery({ queryKey: ["cwe", cweId], queryFn: () => getCwe(cweId), retry: false });
  const data = cwe.data;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent size="lg" className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{data ? `CWE-${data.cwe_id} · ${data.name}` : `CWE-${cweId}`}</DialogTitle>
          <DialogDescription>Weakness details from MITRE and what in this app points at it.</DialogDescription>
        </DialogHeader>
        {cwe.error ? <Alert tone="error" title="Could not load this CWE" compact>{cwe.error.message}</Alert> : null}
        {!data && !cwe.error ? <p className="mt-4 text-body-sm text-ink-muted">Loading…</p> : null}
        {data ? (
          <div className="mt-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-caption text-ink-muted">
              {data.abstraction}
              <MappingBadge mapping={data.mapping} />
              <a className="text-brand focus-ring" href={`https://cwe.mitre.org/data/definitions/${data.cwe_id}.html`} target="_blank" rel="noreferrer">Open on cwe.mitre.org</a>
            </div>
            <Text title="Description" value={data.description} />
            <Text title="Impact" value={data.impact} />
            <Text title="Recommendation" value={data.recommendation} />
            <section>
              <h3 className="text-caption text-ink-muted">CVE with this CWE ({data.cves.length})</h3>
              <ul aria-label="CVE with this CWE" className="mt-1 flex flex-col divide-y divide-border">
                {data.cves.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-body-sm text-ink-secondary">
                    <a className="font-medium text-brand focus-ring" href={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(c.cve_id)}`} target="_blank" rel="noreferrer">{c.cve_id}</a>
                    {c.severity ? <SeverityBadge severity={toSeverityKey(c.severity)} count={c.cvss_score ?? undefined} /> : null}
                    <span className="line-clamp-1 min-w-0 flex-1">{c.description}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="text-caption text-ink-muted">Catalog entries with this CWE ({data.catalog.length})</h3>
              <ul aria-label="Catalog entries with this CWE" className="mt-1 flex flex-col gap-1">
                {data.catalog.map((c) => (
                  <li key={c.vulna_id} className="flex items-center gap-2 text-body-sm text-ink">
                    <SeverityBadge severity={toSeverityKey(c.severity)} />
                    {c.title}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="quiet" onClick={onClose}>Close</Button>
          {canAdd && data ? <Button type="button" variant="outline" leadingIcon={<Plus />} onClick={() => onAddToCatalog(`CWE-${data.cwe_id}`)}>Add to catalog</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
