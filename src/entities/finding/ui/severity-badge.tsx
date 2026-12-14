/**
 * SeverityBadge — satu-satunya tampilan severity di aplikasi: blok warna penuh
 * dengan kata severity di dalamnya. Dipakai di semua menu supaya warnanya sama
 * dengan dashboard, tabel report, dan file Word.
 *
 * Warna datang dari token sev-* dan pasangannya sev-*-on (kontrasnya diaudit
 * `tokens:check`). Kata dirender dari peta internal, bukan dari props, sehingga
 * warna tidak pernah dipakai sendirian.
 */
import * as React from "react";
import { cn } from "@/shared/lib/cn";

const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

type Severity = (typeof SEVERITIES)[number];

const SEVERITY_META: Record<Severity, { label: string }> = {
  critical: { label: "Critical" },
  high: { label: "High" },
  medium: { label: "Medium" },
  low: { label: "Low" },
  info: { label: "Info" },
};

/** Urutan triage, paling berat lebih dulu. Dipakai juga untuk sort tabel. */
const SEVERITY_ORDER: readonly Severity[] = SEVERITIES;

/** Peringkat numerik untuk comparator tabel. Critical = 0. */
function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity);
}

/** Warna blok penuh per severity; juga dipakai pemanggil yang hanya menampilkan angka. */
const SEVERITY_SOLID: Record<Severity, string> = {
  critical: "bg-sev-critical text-sev-critical-on",
  high: "bg-sev-high text-sev-high-on",
  medium: "bg-sev-medium text-sev-medium-on",
  low: "bg-sev-low text-sev-low-on",
  info: "bg-sev-info text-sev-info-on",
};

type SeverityBadgeProps = Omit<React.ComponentPropsWithoutRef<"span">, "children"> & {
  severity: Severity;
  /** Jumlah temuan pada severity ini, mis. "12". Opsional. */
  count?: number;
};

function SeverityBadge({ severity, count, className, ...props }: SeverityBadgeProps) {
  return (
    <span
      data-slot="severity-badge"
      data-severity={severity}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2 py-1 text-xs font-medium",
        SEVERITY_SOLID[severity],
        className,
      )}
      {...props}
    >
      {SEVERITY_META[severity].label}
      {count === undefined ? null : <span className="tabular">{count}</span>}
    </span>
  );
}

export { SeverityBadge, SEVERITY_META, SEVERITY_ORDER, SEVERITY_SOLID, severityRank };
export type { Severity, SeverityBadgeProps };
