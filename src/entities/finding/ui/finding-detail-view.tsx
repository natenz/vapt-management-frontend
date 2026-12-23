import { toSeverityKey } from "@/shared/lib/format";
import { RichText } from "@/shared/ui/rich-text";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs, TabsContent } from "@/shared/ui/tabs";
import { findingRows, type FindingRow } from "../model/finding-rows";
import type { Finding } from "../model/types";
import { CvssDetails } from "./cvss-details";
import { EvidencePhoto } from "./evidence-photo";
import { SeverityBadge } from "./severity-badge";

const TABS = [
  ["overview", "Overview"],
  ["description", "Description"],
  ["recommendation", "Recommendation"],
  ["evidence", "Evidence"],
] as const;

const DESCRIPTION = new Set(["description", "impact", "test_scenario", "pentester_note"]);
const RECOMMENDATION = new Set(["recommendation", "references"]);
/** Isian yang bisa berformat; sisanya ditulis persis seperti tersimpan. */
const FORMATTED = new Set(["description", "impact", "recommendation", "references"]);

function Rows({ rows, columns = false }: { rows: FindingRow[]; columns?: boolean }) {
  if (rows.length === 0) return <p className="text-body-sm text-ink-muted">Nothing recorded.</p>;
  return (
    <dl className={columns ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
      {rows.map(({ key, label, value }) => (
        <div key={key} className="min-w-0 text-body-sm">
          <dt className="text-caption text-ink-muted">{label}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-ink-secondary">{value && FORMATTED.has(key) ? <RichText text={value} /> : value || "-"}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Isi detail satu temuan, dibagi per tab supaya tidak jadi satu halaman panjang.
 * Dipakai modal Findings di proyek dan modal Details di halaman Report.
 */
export function FindingDetailView({ finding: f, assetType }: { finding: Finding; assetType?: string | null }) {
  const rows = findingRows(f, assetType);
  const description = rows.filter((r) => DESCRIPTION.has(r.key));
  const recommendation = rows.filter((r) => RECOMMENDATION.has(r.key));
  const overview = rows.filter((r) => !DESCRIPTION.has(r.key) && !RECOMMENDATION.has(r.key));
  const evidences = f.evidences ?? [];
  const photos = evidences.filter((e) => e.s3_bucket === "local");
  const files = evidences.filter((e) => e.s3_bucket !== "local");

  return (
    // Mengisi sisa tinggi modal; yang menggulung isi tabnya, bilah tab tetap di tempat.
    <Tabs defaultValue="overview" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <SegmentedTabsList aria-label="Finding detail" className="max-w-full shrink-0 self-start overflow-x-auto">
        {TABS.map(([value, label]) => (
          <SegmentedTabsTrigger key={value} value={value}>
            {label}
          </SegmentedTabsTrigger>
        ))}
      </SegmentedTabsList>

      <TabsContent value="overview" className="mt-0 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        <Rows rows={overview} columns />
        {f.status_note ? <Rows rows={[{ key: "status_note", label: "Note", value: f.status_note }]} /> : null}
        <CvssDetails finding={f} />
      </TabsContent>
      <TabsContent value="description" className="mt-0 min-h-0 flex-1 overflow-y-auto">
        <Rows rows={description} />
        {(f.cves?.length ?? 0) > 0 ? (
          <div className="mt-3 flex flex-col gap-2">
            <p className="text-caption text-ink-muted">CVE</p>
            <ul aria-label={`CVE ${f.custom_title}`} className="flex flex-col gap-2">
              {f.cves!.map((c) => (
                <li key={c.id} className="text-body-sm text-ink-secondary">
                  <span className="flex flex-wrap items-center gap-2">
                    <a className="font-medium text-brand focus-ring" href={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(c.cve_id)}`} target="_blank" rel="noreferrer">{c.cve_id}</a>
                    {c.severity ? <SeverityBadge severity={toSeverityKey(c.severity)} count={c.cvss_score ?? undefined} /> : null}
                    <span className="text-caption text-ink-muted">{c.cwes.map((n) => `CWE-${n}`).join(", ")}</span>
                  </span>
                  <span className="mt-1 line-clamp-2 break-words">{c.description}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </TabsContent>
      <TabsContent value="recommendation" className="mt-0 min-h-0 flex-1 overflow-y-auto">
        <Rows rows={recommendation} />
      </TabsContent>
      <TabsContent value="evidence" className="mt-0 min-h-0 flex-1 overflow-y-auto">
        {evidences.length === 0 ? <p className="text-body-sm text-ink-muted">No evidence uploaded.</p> : null}
        {photos.length > 0 ? (
          <div className="flex flex-wrap gap-2" aria-label={`Evidence ${f.custom_title}`}>
            {photos.map((e) => (
              <EvidencePhoto key={e.evidence_id} evidence={e} />
            ))}
          </div>
        ) : null}
        {files.length > 0 ? (
          <ul className="flex flex-col gap-1 break-all text-body-sm text-ink-secondary">
            {files.map((e) => (
              <li key={e.evidence_id}>{e.file_name}</li>
            ))}
          </ul>
        ) : null}
      </TabsContent>
    </Tabs>
  );
}
