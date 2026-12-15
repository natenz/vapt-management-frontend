import {
  FileEdit,
  Crosshair,
  ShieldAlert,
  LineChart,
  FileCheck,
  Wrench,
  RefreshCw,
  FileSpreadsheet,
  Presentation,
  CheckCircle2,
  Circle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { projectStatusLabel } from "@/shared/lib/status-label";

export interface StatusConfig {
  icon: LucideIcon;
  /** Chip pastel untuk label tahap di Gantt dan timeline. */
  className: string;
  /** Warna blok badge status, sama di kedua tema. */
  solid: string;
}

/*
 * Tema terang: latar pastel solid + ikon gelap.
 * Tema gelap: latar tint transparan (menyatu dengan permukaan gelap) + ikon terang,
 * agar chip tidak tampil sebagai kotak putih yang mencolok.
 */
const STATUS_CONFIG: Record<string, StatusConfig> = {
  Draft: {
    icon: FileEdit,
    solid: "bg-slate-600",
    className: "bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300",
  },
  Scoping: {
    icon: Crosshair,
    solid: "bg-cyan-700",
    className: "bg-cyan-50 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300",
  },
  Assessment: {
    icon: ShieldAlert,
    solid: "bg-amber-700",
    className: "bg-amber-50 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  },
  Analysis: {
    icon: LineChart,
    solid: "bg-indigo-600",
    className: "bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300",
  },
  "Initial Report": {
    icon: FileCheck,
    solid: "bg-blue-700",
    className: "bg-blue-50 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300",
  },
  Remediasi: {
    icon: Wrench,
    solid: "bg-rose-700",
    className: "bg-rose-50 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
  },
  Retesting: {
    icon: RefreshCw,
    solid: "bg-purple-700",
    className: "bg-purple-50 text-purple-700 dark:bg-purple-400/15 dark:text-purple-300",
  },
  "Final Report Drafting": {
    icon: FileSpreadsheet,
    solid: "bg-fuchsia-700",
    className: "bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300",
  },
  "Final Presentation": {
    icon: Presentation,
    solid: "bg-emerald-700",
    className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
  Done: {
    icon: CheckCircle2,
    solid: "bg-green-700",
    className: "bg-green-50 text-green-700 dark:bg-green-400/15 dark:text-green-300",
  },
};

const FALLBACK_STYLE: StatusConfig = {
  icon: Circle,
  className: "bg-surface-subtle text-ink-secondary",
  solid: "bg-slate-600",
};

/**
 * Ikon + kelas chip pastel per status/tahap proyek. Dipakai juga oleh label
 * tahap di Gantt detail proyek agar warnanya sama dengan badge status.
 */
export function getProjectStatusStyle(name?: string | null): StatusConfig {
  return (name && STATUS_CONFIG[name]) || FALLBACK_STYLE;
}

export function ProjectStatusBadge({
  name,
  className,
  size = "md",
}: {
  name?: string | null;
  className?: string;
  /** "sm" untuk kepala halaman proyek (di bawah nama) dan daftar proyek. */
  size?: "md" | "sm";
}) {
  const label = name ?? "-";
  const config = getProjectStatusStyle(label);
  const Icon = config.icon;

  return (
    <span
      data-slot="project-status-badge"
      className={cn("inline-flex items-center gap-2 whitespace-nowrap", className)}
    >
      <span
        data-slot="project-status-chip"
        className={cn(
          "inline-flex items-center rounded-sm",
          size === "sm" ? "gap-1 px-1.5 py-0.5 text-xs" : "gap-1.5 px-2 py-1 text-body-sm",
          // Warna teks sesudah ukuran: twMerge membuang salah satu dari dua kelas text-* yang tak dikenalnya.
          "font-normal text-white",
          config.solid,
        )}
      >
        <Icon className={cn("shrink-0", size === "sm" ? "size-3" : "size-3.5")} aria-hidden />
        <span>{projectStatusLabel(label)}</span>
      </span>
    </span>
  );
}
