import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Activity,
  AlertTriangle,
  BookCheck,
  Check,
  FileText,
  Pencil,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  CATALOG_TYPE_LABEL,
  catalogAppliesTo,
  catalogCves,
  catalogCvssOrigin,
  catalogTypes,
  listCatalog,
  reviewCatalog,
  type CatalogVulna,
} from "@/entities/catalog";
import { SeverityBadge, severityRank } from "@/entities/finding";
import { useAccess } from "@/entities/session";
import { CatalogEntryDialog, DeleteCatalogDialog, ImportCatalogDialog, ApproveAllButton } from "@/features/manage-catalog";
import { cvssRating } from "@/shared/lib/cvss";
import { toSeverityKey } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { RowActions } from "@/shared/ui/row-actions";
import { DataTable } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import {
  SegmentedTabsList,
  SegmentedTabsTrigger,
  Tabs,
  TabsContent,
} from "@/shared/ui/tabs";
import { notify } from "@/shared/ui/toast";
import {
  EMPTY_CATALOG_FILTERS,
  PAGE_SIZE_OPTIONS,
  applyCatalogFilters,
  getSeverityOptions,
  hasAnyFilter,
  parseCatalogFilters,
  parseCatalogType,
  parseCatalogView,
  writeCatalogType,
  writeCatalogView,
  type CatalogView,
  parsePageSize,
  writeCatalogFilters,
  writePageSize,
  type CatalogFilters,
} from "../model/catalog-filters";
import { CatalogDetailDialog } from "./catalog-detail-dialog";
import { CatalogFilterBar } from "./catalog-filter-bar";
import { CatalogSectionTabs, parseCatalogSection } from "./catalog-section-tabs";
import { CveButton } from "./cve-detail-dialog";
import { CveSection } from "./cve-section";
import { CweSection } from "./cwe-section";
import { CatalogTypeChips } from "./catalog-type-chips";

const baseColumns: ColumnDef<CatalogVulna>[] = [
  {
    accessorKey: "title",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <ShieldAlert className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Vulnerability</span>
      </span>
    ),
    cell: ({ row }) => <span className="text-title-sm font-normal text-ink">{row.original.title}</span>,
  },
  {
    accessorKey: "severity",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <AlertTriangle
          className="size-3.5 shrink-0 text-ink-muted"
          aria-hidden
        />
        <span>Severity</span>
      </span>
    ),
    sortingFn: (rowA, rowB) => {
      const rankA = severityRank(toSeverityKey(rowA.original.severity));
      const rankB = severityRank(toSeverityKey(rowB.original.severity));
      return rankA - rankB;
    },
    cell: ({ row }) => (
      <SeverityBadge severity={toSeverityKey(row.original.severity)} />
    ),
  },
  {
    accessorKey: "cwe",
    header: () => <span className="font-normal normal-case">CWE</span>,
    cell: ({ row }) => row.original.cwe
      ? <span className="text-body-sm text-ink-secondary">{row.original.cwe}</span>
      : <span className="text-caption whitespace-nowrap text-ink-muted">No CWE</span>,
  },
  {
    id: "cves",
    header: () => <span className="font-normal normal-case">CVE</span>,
    enableSorting: false,
    cell: ({ row }) => {
      const cves = catalogCves(row.original);
      if (cves.length === 0) return <span className="text-caption whitespace-nowrap text-ink-muted">No CVE</span>;
      return (
        <span className="flex flex-col text-body-sm whitespace-nowrap text-ink-secondary">
          {cves.slice(0, 2).map((c) => <CveButton key={c.cve_id} cveId={c.cve_id} />)}
          {cves.length > 2 ? <span className="text-caption text-ink-muted">+{cves.length - 2} more</span> : null}
        </span>
      );
    },
  },
  {
    id: "asset_types",
    header: () => <span className="font-normal whitespace-nowrap normal-case">Applies to</span>,
    enableSorting: false,
    cell: ({ row }) => {
      const kinds = catalogTypes(row.original);
      return (
        <span className="flex flex-wrap gap-1">
          {kinds.length ? (
            kinds.map((k) => (
              <span key={k} className="rounded-sm bg-surface-subtle px-2 py-0.5 text-caption text-ink-secondary">
                {CATALOG_TYPE_LABEL[k]}
              </span>
            ))
          ) : (
            <span className="rounded-sm bg-success-bg px-2 py-0.5 text-caption whitespace-nowrap text-success">All types</span>
          )}
        </span>
      );
    },
  },
  {
    accessorKey: "cvss_score",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <Activity className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>CVSS</span>
      </span>
    ),
    meta: { numeric: true },
    cell: ({ row }) => {
      const score = row.original.cvss_score;
      if (score == null) return "-";
      return (
        <span className="flex flex-col">
          <span className="whitespace-nowrap">{`${score.toFixed(1)} · ${row.original.cvss_rating ?? cvssRating(score)}`}</span>
          <span className="text-caption text-ink-muted">{catalogCvssOrigin(row.original)}</span>
        </span>
      );
    },
  },
  {
    accessorKey: "remediation_recommendation",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <FileText className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Recommendation</span>
      </span>
    ),
    enableSorting: false,
    cell: ({ row }) => (
      <span className="line-clamp-2 text-body-sm text-ink-secondary">
        {row.original.remediation_recommendation}
      </span>
    ),
  },
];

const editAction = (entry: CatalogVulna, onEdit: (c: CatalogVulna) => void) => ({
  label: "Edit",
  icon: <Pencil aria-hidden />,
  onSelect: () => onEdit(entry),
});

export function CatalogPage() {
  const [searchParams] = useSearchParams();
  const section = parseCatalogSection(searchParams);
  if (section === "cwe") return <CweSection />;
  if (section === "cve") return <CveSection />;
  return <VulnerabilitiesSection />;
}

function VulnerabilitiesSection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(
    () => parseCatalogFilters(searchParams),
    [searchParams],
  );
  const pageSize = parsePageSize(searchParams);
  const view = parseCatalogView(searchParams, ["approved", "pending"]);
  const setView = (next: string) =>
    setSearchParams((prev) => writeCatalogView(next as CatalogView, prev));

  const setFilters = (next: CatalogFilters) =>
    setSearchParams((prev) => writeCatalogFilters(next, prev), {
      replace: true,
    });
  const setPageSize = (next: number) =>
    setSearchParams((prev) => writePageSize(next, prev), { replace: true });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogVulna | null>(null);
  const [viewing, setViewing] = useState<CatalogVulna | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<CatalogVulna | null>(null);
  const queryClient = useQueryClient();
  const access = useAccess();
  // Yang boleh approve menambah dan meninjau langsung; yang boleh membuat tanpa approve hanya mengusulkan.
  const canApprove = access.can("catalog", "can_approve");
  const canCreate = access.can("catalog", "can_create");
  const canUpdate = access.can("catalog", "can_update");
  const canDelete = access.can("catalog", "can_delete");
  const canPropose = canCreate && !canApprove;

  const approved = useQuery({
    queryKey: ["catalog", "approved"],
    queryFn: () => listCatalog({ status: "approved" }),
  });
  const pending = useQuery({
    queryKey: ["catalog", "pending"],
    queryFn: () => listCatalog({ status: "pending" }),
  });

  const review = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: number;
      status: "approved" | "rejected";
    }) => reviewCatalog(id, status),
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      notify.success(
        vars.status === "approved"
          ? "Submission approved and added to the catalog"
          : "Submission rejected",
      );
    },
  });

  const approvedRows = useMemo(
    () =>
      (approved.data ?? []).filter((c) => !c.status || c.status === "approved"),
    [approved.data],
  );
  const pendingRows = useMemo(() => pending.data ?? [], [pending.data]);

  const selectedType = parseCatalogType(searchParams);

  const filteredApproved = useMemo(
    () => applyCatalogFilters(approvedRows, filters).filter((c) => !selectedType || catalogAppliesTo(c, selectedType)),
    [approvedRows, filters, selectedType],
  );
  const filteredPending = useMemo(
    () => applyCatalogFilters(pendingRows, filters).filter((c) => !selectedType || catalogAppliesTo(c, selectedType)),
    [pendingRows, filters, selectedType],
  );

  const isFiltered = hasAnyFilter(filters) || Boolean(selectedType);
  const resetFilters = () =>
    setSearchParams((prev) => writeCatalogType("", writeCatalogFilters(EMPTY_CATALOG_FILTERS, prev)), { replace: true });

  const activeRows = view === "pending" ? pendingRows : approvedRows;
  const filteredRows = view === "pending" ? filteredPending : filteredApproved;
  const severityOptions = useMemo(
    () => getSeverityOptions(activeRows),
    [activeRows],
  );

  // Usulan diringkas jadi sedikit kolom supaya tombol persetujuan selalu terlihat; rincian ada di popup baris.
  const pendingColumns = useMemo<ColumnDef<CatalogVulna>[]>(
    () => [
      {
        ...baseColumns[0]!,
        cell: ({ row }) => {
          const cves = catalogCves(row.original);
          const ids = [row.original.cwe, cves[0] ? `${cves[0].cve_id}${cves.length > 1 ? ` +${cves.length - 1}` : ""}` : ""].filter(Boolean).join(" · ");
          return (
            <span className="flex min-w-0 flex-col">
              <span className="text-title-sm font-normal text-ink">{row.original.title}</span>
              {ids ? <span className="text-caption text-ink-muted">{ids}</span> : null}
            </span>
          );
        },
      },
      {
        ...baseColumns[1]!,
        cell: ({ row }) => (
          <span className="flex flex-col items-start gap-1">
            <SeverityBadge severity={toSeverityKey(row.original.severity)} />
            {row.original.cvss_score == null ? null : <span className="text-caption text-ink-muted tabular-nums">{row.original.cvss_score.toFixed(1)}</span>}
          </span>
        ),
      },
      {
        id: "creator",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <UserIcon
              className="size-3.5 shrink-0 text-ink-muted"
              aria-hidden
            />
            <span>Submitted by</span>
          </span>
        ),
        cell: ({ row }) => (
          <span className="text-body-sm text-ink-secondary">
            {row.original.creator?.profile?.full_name ??
              row.original.creator?.username ??
              "-"}
          </span>
        ),
      },
    ],
    [],
  );

  const reviewColumns = useMemo<ColumnDef<CatalogVulna>[]>(
    () => [
      ...pendingColumns,
      {
        id: "actions",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <SlidersHorizontal
              className="size-3.5 shrink-0 text-ink-muted"
              aria-hidden
            />
            <span>Actions</span>
          </span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="solid"
              leadingIcon={<Check />}
              disabled={review.isPending}
              onClick={() =>
                review.mutate({ id: row.original.vulna_id, status: "approved" })
              }
            >
              Approve
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              leadingIcon={<X />}
              disabled={review.isPending}
              onClick={() =>
                review.mutate({ id: row.original.vulna_id, status: "rejected" })
              }
            >
              Reject
            </Button>
            {canUpdate ? <RowActions label={`Actions for ${row.original.title}`} actions={[editAction(row.original, setEditing)]} /> : null}
          </span>
        ),
      },
    ],
    [pendingColumns, review, canUpdate],
  );

  const editableColumns = useMemo<ColumnDef<CatalogVulna>[]>(
    () => [
      ...baseColumns,
      {
        id: "actions",
        header: () => <span className="font-normal normal-case">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            label={`Actions for ${row.original.title}`}
            actions={[
              ...(canUpdate ? [editAction(row.original, setEditing)] : []),
              ...(canDelete
                ? [{ label: "Delete", icon: <Trash2 aria-hidden />, danger: true, onSelect: () => setDeleting(row.original) }]
                : []),
            ]}
          />
        ),
      },
    ],
    [baseColumns, canUpdate, canDelete],
  );

  const error = approved.error ?? pending.error;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Catalog"
        action={
          canCreate || canUpdate ? (
            <div className="flex flex-wrap gap-2">
              {canUpdate ? (
                <Button variant="outline" leadingIcon={<Upload />} onClick={() => setImporting(true)}>
                  Import CSV
                </Button>
              ) : null}
              {canCreate ? (
                <Button
                  variant="solid"
                  leadingIcon={<Plus />}
                  onClick={() => setOpen(true)}
                >
                  {canApprove ? "Add to catalog" : "Propose to catalog"}
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />
      <CatalogSectionTabs active="vulnerabilities" />
      {error ? (
        <Alert tone="error" title="Could not load the catalog">
          {error.message}
        </Alert>
      ) : null}
      {review.error ? (
        <Alert tone="error" title="Could not process the submission" compact>
          {review.error.message}
        </Alert>
      ) : null}

      <Tabs
        value={view}
        onValueChange={setView}
        className="flex min-w-0 flex-col gap-5"
      >
        <SegmentedTabsList
          aria-label="Catalog sections"
          className="h-9 max-w-full self-start"
        >
          <SegmentedTabsTrigger value="approved" className="gap-2">
            Approved
            <span className="rounded-full bg-success-bg px-2 py-0.5 text-caption text-success tabular-nums">
              {approved.data ? approvedRows.length : "..."}
            </span>
          </SegmentedTabsTrigger>
          <SegmentedTabsTrigger value="pending" className="gap-2">
            Pending approval
            <span className="rounded-full bg-warning-bg px-2 py-0.5 text-caption text-warning tabular-nums">
              {pending.data ? pendingRows.length : "..."}
            </span>
          </SegmentedTabsTrigger>
        </SegmentedTabsList>
        <CatalogFilterBar
          filters={filters}
          onChange={setFilters}
          severityOptions={severityOptions}
          noun={view === "pending" ? "submissions" : "vulnerabilities"}
          resultCount={filteredRows.length}
          totalCount={activeRows.length}
          narrowed={Boolean(selectedType)}
        />
        <CatalogTypeChips
          selected={selectedType}
          onSelect={(type) => setSearchParams((prev) => writeCatalogType(type, prev), { replace: true })}
        />

        <TabsContent value="pending" className="mt-0" asChild>
          <section
            className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <h2
                      id="catalog-pending-heading"
                      className="text-title-sm font-semibold text-ink"
                    >
                      Pending approval
                    </h2>
                    <span className="rounded-full bg-warning-bg px-2 py-0.5 text-caption font-medium text-warning tabular-nums">
                      {filteredPending.length}
                    </span>
                  </div>
                  <p className="text-caption text-ink-muted">
                    Vulnerabilities proposed by pentesters, waiting for Tech Lead review.
                  </p>
                </div>
              </div>
              {canApprove ? <ApproveAllButton entries={filteredPending} /> : null}
            </div>

            <DataTable
              key="table-pending"
              onRowClick={setViewing}
              getRowAriaLabel={(c) => `Open ${c.title}`}
              columns={canApprove ? reviewColumns : pendingColumns}
              data={filteredPending}
              noun="submissions"
              caption="Catalog submissions pending approval"
              isLoading={pending.isLoading}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={setPageSize}
              getRowId={(c) => String(c.vulna_id)}
              emptyState={
                isFiltered ? (
                  <EmptyState
                    icon={<BookCheck />}
                    title="No matching submissions"
                    description="Try another keyword or fewer severity filters."
                    action={
                      <Button
                        variant="quiet"
                        onClick={resetFilters}
                      >
                        Reset filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={<BookCheck />}
                    title="No submissions pending approval"
                    description="New submissions from pentesters appear here for you to check."
                  />
                )
              }
            />
          </section>
        </TabsContent>

        <TabsContent value="approved" className="mt-0" asChild>
          <section
            className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <h2
                      id="catalog-approved-heading"
                      className="text-title-sm font-semibold text-ink"
                    >
                      Approved Vulnerability Catalog
                    </h2>
                    <span className="rounded-full bg-success-bg px-2 py-0.5 text-caption font-medium text-success tabular-nums">
                      {filteredApproved.length}
                    </span>
                  </div>
                  <p className="text-caption text-ink-muted">
                    Standard vulnerabilities ready for the team to use when recording findings.
                  </p>
                </div>
              </div>
            </div>

            <DataTable
              key="table-approved"
              onRowClick={setViewing}
              getRowAriaLabel={(c) => `Open ${c.title}`}
              columns={canUpdate || canDelete ? editableColumns : baseColumns}
              data={filteredApproved}
              noun="vulnerabilities"
              caption="Approved vulnerability catalog"
              isLoading={approved.isLoading}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={setPageSize}
              getRowId={(c) => String(c.vulna_id)}
              emptyState={
                isFiltered ? (
                  <EmptyState
                    icon={<BookCheck />}
                    title="No matching vulnerabilities"
                    description="Try another keyword or fewer severity filters."
                    action={
                      <Button
                        variant="quiet"
                        onClick={resetFilters}
                      >
                        Reset filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={<BookCheck />}
                    title="No approved vulnerabilities yet"
                    description="Approved vulnerabilities appear here."
                  />
                )
              }
            />
          </section>
        </TabsContent>
      </Tabs>
      {[...(approved.data ?? []), ...(pending.data ?? [])].some((c) => c.cwe) ? (
        <p className="text-caption text-ink-muted">
          Contains CWE content © 2006-2026 The MITRE Corporation.{" "}
          <a href="https://cwe.mitre.org/about/termsofuse.html" target="_blank" rel="noreferrer" className="underline focus-ring">
            CWE Terms of Use
          </a>
        </p>
      ) : null}

      <CatalogEntryDialog open={open} onOpenChange={setOpen} proposing={canPropose} />
      {importing ? <ImportCatalogDialog open onOpenChange={setImporting} /> : null}
      {viewing ? <CatalogDetailDialog entry={viewing} onClose={() => setViewing(null)} onEdit={canUpdate ? () => { setEditing(viewing); setViewing(null); } : undefined} /> : null}
      {deleting ? <DeleteCatalogDialog key={deleting.vulna_id} entry={deleting} onClose={() => setDeleting(null)} /> : null}
      {editing ? (
        <CatalogEntryDialog key={editing.vulna_id} entry={editing} open onOpenChange={(next) => !next && setEditing(null)} />
      ) : null}
    </div>
  );
}
