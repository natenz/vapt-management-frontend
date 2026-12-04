/**
 * Sub menu halaman proyek. Tiap tab adalah URL sendiri, jadi dibuat dari tautan (bukan Radix Tabs)
 * dengan gaya chip yang sama seperti `TabChip`.
 */
import { useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router";
import { cn } from "@/shared/lib/cn";

const TABS = [
  { path: "", label: "Summary" },
  { path: "assets", label: "Asset" },
  { path: "schedule", label: "Schedule" },
  { path: "findings", label: "Findings" },
  { path: "report", label: "Report" },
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

  // Di layar sempit tab di ujung kanan bisa tersembunyi, misalnya saat dibuka dari tautan.
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  return (
    <nav ref={navRef} aria-label="Project sections" className="[scrollbar-width:none] overflow-x-auto border-b border-border pb-3">
      <ul className="flex w-max gap-2 p-0.5">
        {TABS.filter((t) => t.path !== "report" || canOpenReport).map((t) => (
          <li key={t.label}>
            <NavLink
              to={t.path ? `/projects/${projectId}/${t.path}` : `/projects/${projectId}`}
              end={t.path === ""}
              className={({ isActive }) =>
                cn(
                  "flex min-h-10 items-center gap-2 rounded-md border px-4 py-2 text-title-sm whitespace-nowrap focus-ring",
                  "transition-[background-color,border-color] duration-150 ease-out",
                  isActive
                    ? "border-brand-soft bg-brand-soft text-ink"
                    : "border-border bg-surface text-ink-secondary hover:border-border-strong",
                )
              }
            >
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
