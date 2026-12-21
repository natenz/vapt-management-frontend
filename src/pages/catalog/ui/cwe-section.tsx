import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { getCweSync, listCwes, startCweSync, type CweItem } from "@/entities/catalog";
import { useAccess } from "@/entities/session";
import { CatalogEntryDialog } from "@/features/manage-catalog";
import { cn } from "@/shared/lib/cn";
import { fmtDate } from "@/shared/lib/format";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { DataTable } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { Input } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-header";
import { CatalogSectionTabs } from "./catalog-section-tabs";
import { CweDetailDialog } from "./cwe-detail-dialog";
import { MappingBadge } from "./cwe-mapping";

const FILTERS = [
  ["all", "All"],
  ["allowed", "Allowed for mapping"],
  ["cve", "With CVE"],
] as const;
type Filter = (typeof FILTERS)[number][0];

const columns: ColumnDef<CweItem>[] = [
  { accessorKey: "cwe_id", header: () => <span className="whitespace-nowrap">CWE ID</span>, cell: ({ row }) => <span className="font-medium whitespace-nowrap">CWE-{row.original.cwe_id}</span> },
  { accessorKey: "name", header: "Name" },
  { accessorKey: "abstraction", header: "Level" },
  { accessorKey: "mapping", header: "Mapping", cell: ({ row }) => <MappingBadge mapping={row.original.mapping} /> },
  { accessorKey: "cve_count", header: "CVE", meta: { numeric: true }, cell: ({ row }) => row.original.cve_count || "-" },
  { accessorKey: "catalog_count", header: () => <span className="whitespace-nowrap">In catalog</span>, meta: { numeric: true }, cell: ({ row }) => row.original.catalog_count || "-" },
];

/** Pustaka CWE: daftar dari MITRE yang diunduh server lewat tombol Sync. */
export function CweSection() {
  const access = useAccess();
  const canSync = access.can("catalog", "can_update");
  const canAdd = access.can("catalog", "can_create");
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = Number(searchParams.get("cwe")) || null;
  const open = (id: number | null) => setSearchParams(id ? { section: "cwe", cwe: String(id) } : { section: "cwe" }, { replace: true });

  const status = useQuery({
    queryKey: ["cwe-sync"],
    queryFn: getCweSync,
    retry: false,
    refetchInterval: (query) => (query.state.data?.running ? 2000 : false),
  });
  const cwes = useQuery({ queryKey: ["cwes"], queryFn: listCwes, retry: false });
  const sync = useMutation({
    mutationFn: startCweSync,
    onSuccess: (next) => queryClient.setQueryData(["cwe-sync"], next),
  });
  const running = status.data?.running === true;
  // Begitu unduhan selesai, daftar dimuat ulang.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) void queryClient.invalidateQueries({ queryKey: ["cwes"] });
    wasRunning.current = running;
  }, [running, queryClient]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState<string | null>(null);
  const rows = cwes.data ?? [];
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (filter === "allowed" && r.mapping !== "allowed") return false;
      if (filter === "cve" && !r.cve_count) return false;
      const text = `cwe-${r.cwe_id} ${r.name}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [rows, search, filter]);

  const syncButton = canSync ? (
    <Button variant="outline" leadingIcon={<Download />} loading={running || sync.isPending} disabled={status.data?.enabled === false} onClick={() => sync.mutate()}>
      {running ? "Downloading…" : "Sync from MITRE"}
    </Button>
  ) : null;
  const error = cwes.error ?? status.error;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Catalog" action={syncButton ?? undefined} />
      <CatalogSectionTabs active="cwe" />
      {error ? <Alert tone="error" title="Could not load the CWE library">{error.message}</Alert> : null}
      {sync.error ? <Alert tone="error" title="Could not start the download" compact>{sync.error.message}</Alert> : null}
      {status.data?.error ? <Alert tone="error" title={status.data.error} compact /> : null}
      {running ? <p role="status" className="text-body-sm text-ink-muted">Downloading the CWE list from MITRE. This can take a few minutes; you can leave this page.</p> : null}

      {cwes.data && rows.length === 0 ? (
        <EmptyState icon={<Download aria-hidden />} title="The CWE list is not downloaded yet" description={canSync ? "Click Sync from MITRE to fill it." : "Ask a Tech Lead to sync it."} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Input aria-label="Search CWE" placeholder="Search CWE ID or name" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
            <div role="group" aria-label="CWE filter" className="flex flex-wrap gap-2">
              {FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn("h-8 rounded-sm border px-3 text-caption focus-ring", filter === key ? "border-brand text-brand" : "border-border text-ink-secondary hover:text-ink")}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-caption text-ink-muted">
              {plural(shown.length, "weakness", "weaknesses")}
              {status.data?.version ? ` · CWE ${status.data.version}` : ""}
              {status.data?.synced_at ? ` · synced ${fmtDate(status.data.synced_at)}` : ""}
            </span>
          </div>
          <DataTable
            columns={columns}
            data={shown}
            noun="weaknesses"
            caption="CWE library"
            isLoading={cwes.isLoading}
            pageSize={20}
            getRowId={(r) => String(r.cwe_id)}
            onRowClick={(r) => open(r.cwe_id)}
            getRowAriaLabel={(r) => `Open CWE-${r.cwe_id}`}
          />
        </>
      )}
      <p className="text-caption text-ink-muted">CWE is a trademark of The MITRE Corporation. CWE content is used under the CWE Terms of Use.</p>

      {openId ? <CweDetailDialog cweId={openId} onClose={() => open(null)} canAdd={canAdd} onAddToCatalog={(cwe) => { open(null); setAdding(cwe); }} /> : null}
      {adding ? (
        <CatalogEntryDialog open initialCwe={adding} proposing={!access.can("catalog", "can_approve")} onOpenChange={(next) => !next && setAdding(null)} />
      ) : null}
    </div>
  );
}
