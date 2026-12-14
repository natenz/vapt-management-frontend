/**
 * Sub menu halaman proyek. Tiap tab adalah URL sendiri, jadi dibuat dari tautan (bukan Radix Tabs)
 * dengan gaya chip yang sama seperti `TabChip`.
 */
import { Bug, CalendarDays, FileText, LayoutDashboard, Server } from "lucide-react";
import { useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router";
import { useAccess } from "@/entities/session";
import { cn } from "@/shared/lib/cn";

const TABS = [
  { path: "", label: "Summary", icon: LayoutDashboard },
  { path: "assets", label: "Asset", icon: Server, menu: "assets" },
  { path: "schedule", label: "Schedule", icon: CalendarDays, menu: "schedule" },
  { path: "findings", label: "Findings", icon: Bug, menu: "findings" },
  { path: "report", label: "Report", icon: FileText },
] as const;

export function ProjectTabs({
  projectId,
  canOpenReport,
  findingCount,
}: {
  projectId: number;
  canOpenReport: boolean;
  /** Kosong bila daftar temuan belum pernah dimuat. */
  findingCount?: number;
}) {
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const access = useAccess();
  // Tab Report punya aturan sendiri (hak dan tahap proyek); yang lain mengikuti hak read menunya.
  const tabs = TABS.filter((t) => (t.path === "report" ? canOpenReport : !("menu" in t) || access.can(t.menu)));

  // Di layar sempit tab di ujung kanan bisa tersembunyi, misalnya saat dibuka dari tautan.
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  return (
    <nav ref={navRef} aria-label="Project sections" className="[scrollbar-width:none] overflow-x-auto border-b border-border pb-3">
      <ul className="flex w-max gap-2 p-0.5">
        {tabs.map((t) => (
          <li key={t.label}>
            <NavLink
              to={t.path ? `/projects/${projectId}/${t.path}` : `/projects/${projectId}`}
              end={t.path === ""}
              className={({ isActive }) =>
                cn(
                  "flex h-8 items-center gap-1.5 rounded-sm border px-3 text-[13px] font-medium whitespace-nowrap focus-ring",
                  "transition-[background-color,border-color] duration-150 ease-out",
                  isActive
                    ? "border-brand-soft bg-brand-soft text-ink"
                    : "border-border bg-surface text-ink-secondary hover:border-border-strong",
                )
              }
            >
              <t.icon className="size-4 shrink-0" aria-hidden="true" />
              {t.label}
              {t.path === "findings" && findingCount !== undefined ? (
                <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-surface-subtle px-2 py-0.5 text-badge text-ink-secondary tabular">
                  {findingCount}
                </span>
              ) : null}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
