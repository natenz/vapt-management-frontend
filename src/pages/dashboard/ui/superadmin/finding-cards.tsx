import { CheckCircle2, CircleDot, FolderKanban, ShieldAlert, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { SEVERITY_SOLID } from "@/entities/finding";
import { canOpenReport, ProjectStatusBadge } from "@/entities/project";
import { useAccess } from "@/entities/session";
import { cn } from "@/shared/lib/cn";
import { StatusChip } from "@/shared/ui/badge";
import { BentoCard } from "@/shared/ui/bento-grid";
import { DonutChart, StackedBarChart } from "@/shared/ui/charts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import {
  FINDING_STATUS_ORDER,
  type FindingStatusKey,
  type FindingTotals,
  type RiskRow,
} from "../../model/superadmin-metrics";
import { CardEmpty, CardSkeleton, ColumnLabel } from "./card-states";
import { plural } from "@/shared/lib/plural";

const SEVERITY_COLOR: Record<string, string> = {
  Critical: "var(--color-sev-critical)",
  High: "var(--color-sev-high)",
  Medium: "var(--color-sev-medium)",
  Low: "var(--color-sev-low)",
  Informational: "var(--color-sev-info)",
};

const STATUS_META: Record<
  FindingStatusKey,
  { label: string; tone: "error" | "warning" | "info" | "success"; bar: string; icon: ReactNode }
> = {
  open: { label: "Open", tone: "error", bar: "bg-error", icon: <CircleDot /> },
  closed: { label: "Closed", tone: "success", bar: "bg-success", icon: <CheckCircle2 /> },
};

/**
 * Kolom severity di "Priority Projects". Blok warna penuh sesuai contoh yang disetujui;
 * nama severity ada di judul kolom, jadi artinya tidak bergantung pada warna saja.
 */
const RISK_COLUMNS = [
  // Dari yang paling ringan ke Critical (permintaan PM, 15 Des); urutan barisnya tetap yang paling parah dulu.
  { key: "informational", label: "Info", solid: SEVERITY_SOLID.info },
  { key: "low", label: "Low", solid: SEVERITY_SOLID.low },
  { key: "medium", label: "Medium", solid: SEVERITY_SOLID.medium },
  { key: "high", label: "High", solid: SEVERITY_SOLID.high },
  { key: "critical", label: "Critical", solid: SEVERITY_SOLID.critical },
] as const;

/** Judul kolom angka disamakan dengan ColumnLabel (huruf biasa), sekaligus hemat lebar. */
const NUMBER_HEAD = "font-normal tracking-normal normal-case";

function SeverityCount({ value, solid }: { value: number; solid: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-7 justify-center rounded-sm px-2 py-1 tabular-nums",
        value > 0 ? solid : "text-ink-muted",
      )}
    >
      {value}
    </span>
  );
}

/** Keterangan sebagian report gagal dimuat — angka tetap tampil dari yang berhasil. */
function PartialNote({ failed }: { failed: number }) {
  return failed > 0 ? (
    <p className="mt-3 text-caption text-warning">{plural(failed, "project")} not loaded yet; numbers may be lower.</p>
  ) : null;
}

export function SeverityCard({
  totals,
  isLoading,
  failed,
}: {
  totals: FindingTotals;
  isLoading: boolean;
  failed: number;
}) {
  const segments = Object.entries(totals.openBySeverity).map(([label, value]) => ({
    id: label,
    label: label === "Informational" ? "Info" : label,
    value,
    color: SEVERITY_COLOR[label] ?? "var(--color-ink-muted)",
  }));
  const hasOpen = totals.open > 0;
  return (
    <BentoCard
      colSpan={4}
      role="region"
      aria-label="Open Findings by Severity"
      title="Open Findings by Severity"
      description="All projects, findings still Open."
      icon={<ShieldAlert />}
    >
      {isLoading ? (
        <CardSkeleton rows={5} />
      ) : (
        <>
          <DonutChart
            segments={
              hasOpen
                ? segments
                : [{ label: "No open findings", value: 1, color: "var(--color-surface-subtle)" }]
            }
            centerValue={totals.open}
            centerLabel="open"
            size={150}
            showLegend
          />
          <PartialNote failed={failed} />
        </>
      )}
    </BentoCard>
  );
}

export function FindingStatusCard({
  totals,
  isLoading,
  failed,
}: {
  totals: FindingTotals;
  isLoading: boolean;
  failed: number;
}) {
  const closedRate = totals.total === 0 ? 0 : Math.round((totals.byStatus.closed / totals.total) * 100);
  return (
    <BentoCard
      colSpan={4}
      role="region"
      aria-label="Findings Handling Status"
      title="Handling Status"
      description="How many findings are Closed."
      icon={<Wrench />}
      action={
        <Link to="/reports" className="rounded-xs text-xs text-brand focus-ring hover:underline">
          Report
        </Link>
      }
    >
      {isLoading ? (
        <CardSkeleton rows={4} />
      ) : totals.total === 0 ? (
        <CardEmpty>No findings recorded yet.</CardEmpty>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-title-lg text-ink tabular-nums">{closedRate}%</span>
            <span className="text-xs text-ink-muted">of {plural(totals.total, "finding")} Closed</span>
          </div>
          <StackedBarChart
            items={FINDING_STATUS_ORDER.map((s) => ({
              label: STATUS_META[s].label,
              count: totals.byStatus[s],
              colorClass: STATUS_META[s].bar,
            }))}
            height={8}
            showLabels={false}
          />
          <ul className="grid grid-cols-2 gap-2">
            {FINDING_STATUS_ORDER.map((s) => (
              <li key={s} className="flex items-center justify-between gap-2">
                <StatusChip tone={STATUS_META[s].tone} icon={STATUS_META[s].icon}>
                  {STATUS_META[s].label}
                </StatusChip>
                <span className="text-xs text-ink tabular-nums">{totals.byStatus[s]}</span>
              </li>
            ))}
          </ul>
          <PartialNote failed={failed} />
        </div>
      )}
    </BentoCard>
  );
}

export function PriorityProjectsCard({
  rows,
  isLoading,
  failed,
}: {
  rows: RiskRow[];
  isLoading: boolean;
  failed: number;
}) {
  const access = useAccess();
  // Sebelum report dibuka, barisnya menuju temuan proyek itu.
  const linkFor = ({ project }: RiskRow) => {
    const base = `/projects/${project.project_id}`;
    if (canOpenReport(access, project.status?.status_name ?? "Draft")) return `${base}/report`;
    return access.can("findings") ? `${base}/findings` : base;
  };
  return (
    <BentoCard
      colSpan={8}
      role="region"
      aria-label="Priority Projects"
      title="Priority Projects"
      description="Sorted by unclosed Critical, then High findings."
      icon={<ShieldAlert />}
    >
      {isLoading ? (
        <CardSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <CardEmpty>No projects with open findings.</CardEmpty>
      ) : (
        <div className="overflow-x-auto">
          <Table boxed>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <ColumnLabel icon={<FolderKanban />}>Project</ColumnLabel>
                </TableHead>
                <TableHead>
                  <ColumnLabel icon={<CircleDot />}>Stage</ColumnLabel>
                </TableHead>
                {RISK_COLUMNS.map((c) => (
                  <TableHead key={c.key} className={cn(NUMBER_HEAD, "px-1 text-center")}>
                    {c.label}
                  </TableHead>
                ))}
                <TableHead numeric className={cn(NUMBER_HEAD, "px-2")}>
                  Open
                </TableHead>
                <TableHead numeric className={cn(NUMBER_HEAD, "px-2")}>
                  Closed
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.project.project_id}>
                  <TableCell>
                    <Link
                      to={linkFor(r)}
                      className="flex flex-col rounded-xs focus-ring hover:text-brand"
                    >
                      <span className="text-title-sm font-normal text-ink">{r.project.project_name}</span>
                      <span className="text-caption text-ink-muted">{r.project.client_name}</span>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <ProjectStatusBadge name={r.project.status?.status_name} />
                  </TableCell>
                  {RISK_COLUMNS.map((c) => (
                    <TableCell key={c.key} className="px-1 text-center">
                      <SeverityCount value={r[c.key]} solid={c.solid} />
                    </TableCell>
                  ))}
                  <TableCell numeric className="px-2">
                    {r.open}
                  </TableCell>
                  <TableCell numeric className="px-2">
                    {r.closed}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <PartialNote failed={failed} />
    </BentoCard>
  );
}
