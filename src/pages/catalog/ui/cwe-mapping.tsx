import { cn } from "@/shared/lib/cn";

/** Penilaian MITRE: boleh tidaknya sebuah CWE dipakai sebagai label temuan. */
const MAPPING: Record<string, { label: string; className: string }> = {
  allowed: { label: "Allowed", className: "border-success-border bg-success-bg text-success" },
  allowed_with_review: { label: "Allowed with review", className: "border-warning-border bg-warning-bg text-warning" },
  discouraged: { label: "Discouraged", className: "border-error-border bg-error-bg text-error" },
  prohibited: { label: "Prohibited", className: "border-error-border bg-error-bg text-error" },
};

export function MappingBadge({ mapping }: { mapping: string }) {
  const m = MAPPING[mapping];
  if (!m) return <span className="text-caption text-ink-muted">-</span>;
  return <span className={cn("inline-block rounded-sm border px-2 py-0.5 text-caption whitespace-nowrap", m.className)}>{m.label}</span>;
}
