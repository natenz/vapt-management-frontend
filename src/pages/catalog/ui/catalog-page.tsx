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
  User as UserIcon,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  CATALOG_TYPE_LABEL,
  catalogAppliesTo,
  catalogCvssOrigin,
  catalogTypes,
  listCatalog,
  reviewCatalog,
  type CatalogVulna,
} from "@/entities/catalog";
import { SeverityChip, severityRank } from "@/entities/finding";
import { useSession } from "@/entities/session";
import { CatalogEntryDialog } from "@/features/manage-catalog";
import { cvssRating } from "@/shared/lib/cvss";
import { toSeverityKey } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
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
import { CatalogFilterBar } from "./catalog-filter-bar";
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
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="text-title-sm font-normal text-ink">
          {row.original.title}
        </span>
        <span className="text-caption text-ink-muted">
          {row.original.cve_id || "Tanpa CVE"}
        </span>
      </span>
    ),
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
      <SeverityChip severity={toSeverityKey(row.original.severity)} />
    ),
  },
  {
    id: "asset_types",
    header: () => <span className="font-normal normal-case">Berlaku untuk</span>,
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
            <span className="rounded-sm bg-success-bg px-2 py-0.5 text-caption whitespace-nowrap text-success">Semua tipe</span>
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
        <span>Rekomendasi</span>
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

function EditButton({ entry, onEdit }: { entry: CatalogVulna; onEdit: (c: CatalogVulna) => void }) {
  return (
    <Button type="button" variant="quiet" leadingIcon={<Pencil />} aria-label={`Edit ${entry.title}`} onClick={() => onEdit(entry)}>
      Edit
    </Button>
  );
}

export function CatalogPage() {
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
  const queryClient = useQueryClient();
  const user = useSession((s) => s.user);
  const role = user?.role?.role_name;
  const canApprove = role === "super_admin" || role === "tech_lead";
  const canPropose = role === "pentester";
  const canSubmit = canApprove || canPropose;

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
          ? "Pengajuan disetujui dan masuk catalog"
          : "Pengajuan ditolak",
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

  const pendingColumns = useMemo<ColumnDef<CatalogVulna>[]>(
    () => [
      ...baseColumns,
      {
        id: "creator",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <UserIcon
              className="size-3.5 shrink-0 text-ink-muted"
              aria-hidden
            />
            <span>Pengaju</span>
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
            <span>Aksi</span>
          </span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <EditButton entry={row.original} onEdit={setEditing} />
            <Button
              type="button"
              variant="solid"
              leadingIcon={<Check />}
              disabled={review.isPending}
              onClick={() =>
                review.mutate({ id: row.original.vulna_id, status: "approved" })
              }
            >
              ACC
            </Button>
            <Button
              type="button"
              variant="outline"
              leadingIcon={<X />}
              disabled={review.isPending}
              onClick={() =>
                review.mutate({ id: row.original.vulna_id, status: "rejected" })
              }
            >
              Tolak
            </Button>
          </span>
        ),
      },
    ],
    [pendingColumns, review],
  );

  const editableColumns = useMemo<ColumnDef<CatalogVulna>[]>(
    () => [
      ...baseColumns,
      {
        id: "actions",
        header: () => <span className="font-normal normal-case">Aksi</span>,
        enableSorting: false,
        cell: ({ row }) => <EditButton entry={row.original} onEdit={setEditing} />,
      },
    ],
    [],
  );

  const error = approved.error ?? pending.error;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Catalog"
        action={
          canSubmit ? (
            <Button
              variant="solid"
              leadingIcon={<Plus />}
              onClick={() => setOpen(true)}
            >
              {canApprove ? "Tambah ke catalog" : "Ajukan ke catalog"}
            </Button>
          ) : undefined
        }
      />
      {error ? (
        <Alert tone="error" title="Gagal memuat catalog">
          {error.message}
        </Alert>
      ) : null}
      {review.error ? (
        <Alert tone="error" title="Gagal memproses pengajuan" compact>
          {review.error.message}
        </Alert>
      ) : null}

      <Tabs
        value={view}
        onValueChange={setView}
        className="flex min-w-0 flex-col gap-5"
      >
        <SegmentedTabsList
          aria-label="Bagian katalog"
          className="h-11 max-w-full self-start"
        >
          <SegmentedTabsTrigger value="approved" className="gap-2">
            Disetujui
            <span className="rounded-full bg-success-bg px-2 py-0.5 text-caption text-success tabular-nums">
              {approved.data ? approvedRows.length : "..."}
            </span>
          </SegmentedTabsTrigger>
          <SegmentedTabsTrigger value="pending" className="gap-2">
            Menunggu ACC
            <span className="rounded-full bg-warning-bg px-2 py-0.5 text-caption text-warning tabular-nums">
              {pending.data ? pendingRows.length : "..."}
            </span>
          </SegmentedTabsTrigger>
        </SegmentedTabsList>
        <CatalogFilterBar
          filters={filters}
          onChange={setFilters}
          severityOptions={severityOptions}
          noun={view === "pending" ? "pengajuan" : "kerentanan"}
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
                      Menunggu ACC
                    </h2>
                    <span className="rounded-full bg-warning-bg px-2 py-0.5 text-caption font-medium text-warning tabular-nums">
                      {filteredPending.length}
                    </span>
                  </div>
                  <p className="text-caption text-ink-muted">
                    Daftar usulan vulnerability yang diajukan pentester dan
                    menunggu peninjauan Tech Lead.
                  </p>
                </div>
              </div>
            </div>

            <DataTable
              key="table-pending"
              columns={canApprove ? reviewColumns : pendingColumns}
              data={filteredPending}
              noun="pengajuan"
              caption="Pengajuan catalog menunggu ACC"
              isLoading={pending.isLoading}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={setPageSize}
              getRowId={(c) => String(c.vulna_id)}
              emptyState={
                isFiltered ? (
                  <EmptyState
                    icon={<BookCheck />}
                    title="Tidak ada pengajuan yang cocok"
                    description="Coba ubah kata kunci atau kurangi filter severity."
                    action={
                      <Button
                        variant="quiet"
                        onClick={resetFilters}
                      >
                        Reset filter
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={<BookCheck />}
                    title="Tidak ada pengajuan menunggu ACC"
                    description="Pengajuan baru dari pentester akan muncul di sini untuk kamu cek."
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
                      Vulnerability Catalog Disetujui
                    </h2>
                    <span className="rounded-full bg-success-bg px-2 py-0.5 text-caption font-medium text-success tabular-nums">
                      {filteredApproved.length}
                    </span>
                  </div>
                  <p className="text-caption text-ink-muted">
                    Daftar standar vulnerability yang siap digunakan oleh tim
                    saat mencatat findings pengujian.
                  </p>
                </div>
              </div>
            </div>

            <DataTable
              key="table-approved"
              columns={canApprove ? editableColumns : baseColumns}
              data={filteredApproved}
              noun="vulnerabilities"
              caption="Vulnerability Catalog disetujui"
              isLoading={approved.isLoading}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={setPageSize}
              getRowId={(c) => String(c.vulna_id)}
              emptyState={
                isFiltered ? (
                  <EmptyState
                    icon={<BookCheck />}
                    title="Tidak ada vulnerability yang cocok"
                    description="Coba ubah kata kunci atau kurangi filter severity."
                    action={
                      <Button
                        variant="quiet"
                        onClick={resetFilters}
                      >
                        Reset filter
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={<BookCheck />}
                    title="Belum ada vulnerability disetujui"
                    description="Vulnerability yang sudah di-ACC akan muncul di sini."
                  />
                )
              }
            />
          </section>
        </TabsContent>
      </Tabs>

      <CatalogEntryDialog open={open} onOpenChange={setOpen} proposing={canPropose} />
      {editing ? (
        <CatalogEntryDialog key={editing.vulna_id} entry={editing} open onOpenChange={(next) => !next && setEditing(null)} />
      ) : null}
    </div>
  );
}
