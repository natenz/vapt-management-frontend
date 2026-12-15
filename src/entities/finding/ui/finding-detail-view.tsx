import type { ReactNode } from "react";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs, TabsContent } from "@/shared/ui/tabs";
import { findingRows, type FindingRow } from "../model/finding-rows";
import type { Finding } from "../model/types";
import { CvssDetails } from "./cvss-details";
import { EvidencePhoto } from "./evidence-photo";

const TABS = [
  ["overview", "Overview"],
  ["description", "Description"],
  ["recommendation", "Recommendation"],
  ["evidence", "Evidence"],
] as const;

const DESCRIPTION = new Set(["description", "impact", "test_scenario", "pentester_note"]);
const RECOMMENDATION = new Set(["recommendation", "references"]);

function Rows({ rows, columns = false }: { rows: FindingRow[]; columns?: boolean }) {
  if (rows.length === 0) return <p className="text-body-sm text-ink-muted">Nothing recorded.</p>;
  return (
    <dl className={columns ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
      {rows.map(({ key, label, value }) => (
        <div key={key} className="min-w-0 text-body-sm">
          <dt className="text-caption text-ink-muted">{label}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-ink-secondary">{value || "-"}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Isi detail satu temuan, dibagi per tab supaya tidak jadi satu halaman panjang.
 * Dipakai modal Findings di proyek dan modal Details di halaman Report.
 */
export function FindingDetailView({ finding: f, assetType, evidence }: { finding: Finding; assetType?: string | null; evidence?: ReactNode }) {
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
      </TabsContent>
      <TabsContent value="recommendation" className="mt-0 min-h-0 flex-1 overflow-y-auto">
        <Rows rows={recommendation} />
      </TabsContent>
      <TabsContent value="evidence" className="mt-0 min-h-0 flex-1 overflow-y-auto">
        {/* Halaman yang boleh mengubah foto (tab Findings) memasang pengelolanya di sini; yang lain tetap hanya melihat. */}
        {evidence ?? (
          <>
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
          </>
        )}
      </TabsContent>
    </Tabs>
  );
}
