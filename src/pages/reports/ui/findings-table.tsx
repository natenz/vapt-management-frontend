import { Bug, CircleDot, Eye, Gauge, Hash, Server, ShieldAlert } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  cvssSummary,
  findingStatusLabel,
  FindingDetails,
  SeverityBlock,
  severityRank,
  type Finding,
} from "@/entities/finding";
import { cn } from "@/shared/lib/cn";
import { toSeverityKey } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

/** Paling parah dulu; di severity yang sama, skor CVSS tertinggi dulu. */
function bySeverity(a: Finding, b: Finding): number {
  return (
    severityRank(toSeverityKey(a.severity)) - severityRank(toSeverityKey(b.severity)) ||
    (b.cvss_base_score ?? -1) - (a.cvss_base_score ?? -1) ||
    (a.finding_code ?? "").localeCompare(b.finding_code ?? "")
  );
}

/** Angka CVSS saja untuk kolom tabel; temuan lama menyimpan skornya di awal teks CVSS. */
function cvssNumber(f: Finding): string {
  if (f.cvss_base_score != null) return f.cvss_base_score.toFixed(1);
  return f.cvss_score?.trim().match(/^\d{1,2}([.,]\d+)?/)?.[0] ?? "-";
}

function StatusText({ status }: { status: string }) {
  return <span className={cn("whitespace-nowrap", status === "open" ? "text-error" : "text-success")}>{findingStatusLabel(status)}</span>;
}

function Head({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <TableHead className="px-3 font-normal tracking-normal normal-case">
      <span className="inline-flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0">
        {icon}
        {children}
      </span>
    </TableHead>
  );
}

/** Temuan report sebagai tabel ringkas; detail lengkap dibuka di modal. */
export function FindingsTable({
  findings,
  caption,
  assetName,
}: {
  findings: Finding[];
  /** Nama tabel untuk pembaca layar. */
  caption: string;
  /** Diisi bila tabel memuat temuan dari beberapa asset; menambah kolom Asset. */
  assetName?: (finding: Finding) => string;
}) {
  const [selected, setSelected] = useState<Finding | null>(null);
  // Modal dibuka lewat state, jadi fokus dikembalikan sendiri ke tombol yang membukanya.
  const opener = useRef<HTMLElement | null>(null);
  const open = (finding: Finding, from: HTMLElement | null) => {
    opener.current = from;
    setSelected(finding);
  };

  return (
    <>
      <Table boxed>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <Head icon={<Hash aria-hidden />}>Code</Head>
            <Head icon={<Bug aria-hidden />}>Finding</Head>
            {assetName ? <Head icon={<Server aria-hidden />}>Asset</Head> : null}
            <Head icon={<ShieldAlert aria-hidden />}>Severity</Head>
            <Head icon={<Gauge aria-hidden />}>CVSS</Head>
            <Head icon={<CircleDot aria-hidden />}>Status</Head>
            <TableHead className="px-3">
              <span className="sr-only">Details</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...findings].sort(bySeverity).map((f) => (
            <TableRow
              key={f.vulna_id}
              className="cursor-pointer"
              onClick={(event) => open(f, event.currentTarget.querySelector("button"))}
            >
              <TableCell className="px-3 whitespace-nowrap text-ink-muted tabular">{f.finding_code || "-"}</TableCell>
              <TableCell className="min-w-48 px-3 py-2 break-words">{f.custom_title}</TableCell>
              {assetName ? <TableCell className="px-3">{assetName(f)}</TableCell> : null}
              <TableCell className="px-3">
                <SeverityBlock severity={toSeverityKey(f.severity)} />
              </TableCell>
              <TableCell className="px-3 tabular">{cvssNumber(f)}</TableCell>
              <TableCell className="px-3">
                <StatusText status={f.status} />
              </TableCell>
              <TableCell className="px-3 text-right">
                <Button
                  variant="outline"
                  className="h-8 px-2.5 text-xs"
                  leadingIcon={<Eye />}
                  aria-label={`Details of ${f.custom_title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    open(f, event.currentTarget);
                  }}
                >
                  Details
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={selected !== null} onOpenChange={(next) => !next && setSelected(null)}>
        {selected ? (
          <FindingDialogContent
            finding={selected}
            assetName={assetName?.(selected) ?? selected.asset?.asset_name}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function FindingDialogContent({
  finding: f,
  assetName,
  onCloseAutoFocus,
}: {
  finding: Finding;
  assetName?: string;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const cvss = cvssSummary(f);
  const evidences = f.evidences ?? [];
  return (
    <DialogContent size="lg" className="max-h-[90dvh] max-w-3xl overflow-y-auto p-4 sm:p-6" onCloseAutoFocus={onCloseAutoFocus}>
      <DialogHeader className="mb-4 min-w-0">
        <DialogTitle className="text-title-md break-words">{f.custom_title}</DialogTitle>
        <DialogDescription className="text-body-sm break-words text-ink-muted">
          {[f.finding_code, assetName, f.endpoint].filter(Boolean).join(" · ")}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3 text-body-sm">
          <SeverityBlock severity={toSeverityKey(f.severity)} />
          <StatusText status={f.status} />
          {cvss ? <span className="text-ink-muted">{cvss}</span> : null}
        </div>
        <FindingDetails finding={f} />
        {evidences.length ? (
          <div className="text-body-sm">
            <p className="text-caption text-ink-muted">Evidence</p>
            <ul className="mt-1 flex flex-col gap-1 break-all text-ink-secondary">
              {evidences.map((e) => (
                <li key={e.evidence_id}>{e.file_name}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <DialogFooter className="mt-6">
        <DialogClose asChild>
          <Button variant="outline">Close</Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  );
}
