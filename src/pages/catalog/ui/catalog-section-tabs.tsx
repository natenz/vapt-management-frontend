import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { getCweSync, listCatalog, listCves } from "@/entities/catalog";
import { cn } from "@/shared/lib/cn";

export type CatalogSection = "vulnerabilities" | "cwe" | "cve";

export function parseCatalogSection(params: URLSearchParams): CatalogSection {
  const value = params.get("section");
  return value === "cwe" || value === "cve" ? value : "vulnerabilities";
}

/** Tiga pustaka di halaman Catalog: katalog tim, CWE dari MITRE, dan CVE yang ditambahkan tim. */
export function CatalogSectionTabs({ active }: { active: CatalogSection }) {
  const [, setSearchParams] = useSearchParams();
  const approved = useQuery({ queryKey: ["catalog", "approved"], queryFn: () => listCatalog({ status: "approved" }) });
  const cwes = useQuery({ queryKey: ["cwe-sync"], queryFn: getCweSync, retry: false });
  const cves = useQuery({ queryKey: ["cves"], queryFn: listCves, retry: false, staleTime: 60_000 });
  const tabs: { key: CatalogSection; label: string; count?: number }[] = [
    { key: "vulnerabilities", label: "Vulnerabilities", count: approved.data?.length },
    { key: "cwe", label: "CWE", count: cwes.data?.count },
    { key: "cve", label: "CVE", count: cves.data?.length },
  ];
  return (
    <nav aria-label="Catalog libraries" className="flex gap-6 border-b border-border">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-current={active === t.key ? "page" : undefined}
          // Saringan tiap bagian tidak dibawa pindah.
          onClick={() => setSearchParams(t.key === "vulnerabilities" ? {} : { section: t.key })}
          className={cn(
            "-mb-px inline-flex items-center gap-2 border-b-2 py-2 text-button focus-ring",
            active === t.key ? "border-brand text-brand" : "border-transparent text-ink-secondary hover:text-ink",
          )}
        >
          {t.label}
          {t.count === undefined ? null : <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-caption text-ink-secondary tabular-nums">{t.count}</span>}
        </button>
      ))}
    </nav>
  );
}
