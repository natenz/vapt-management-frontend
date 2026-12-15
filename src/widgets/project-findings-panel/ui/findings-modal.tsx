import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Eye, Pencil, Plus, StickyNote, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  canDeleteFinding,
  canEditFinding,
  canRecordFindings,
  compareBySeverity,
  cvssNumber,
  cvssSummary,
  deleteFinding,
  FindingDetailView,
  listFindings,
  SEVERITIES,
  SEVERITY_META,
  SeverityBadge,
  severityRank,
  type Finding,
} from "@/entities/finding";
import { useAccess, useSession } from "@/entities/session";
import type { ProjectDetail } from "@/entities/project";
import { CreateFindingForm } from "@/features/create-finding";
import { toSeverityKey } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { DataTable } from "@/shared/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { FacetFilter } from "@/shared/ui/facet-filter";
import { SearchInput } from "@/shared/ui/input";
import { RowActions, type RowAction } from "@/shared/ui/row-actions";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";
import { allowedFindingStatuses, EDITABLE_STATUSES } from "../model/statuses";
import { EditFindingForm } from "./edit-finding-form";
import { NoteEditor, StatusSelect } from "./finding-status";

type View = { name: "list" } | { name: "add" } | { name: "detail" | "edit" | "note"; id: number };

const LIST: View = { name: "list" };

/**
 * Temuan satu proyek dalam satu modal: daftar, detail, tambah, sunting, dan catatan bergantian di
 * dalamnya (tidak ada modal di atas modal, kecuali konfirmasi hapus). Terpasang berarti terbuka.
 */
export function FindingsModal({ project, onClose }: { project: ProjectDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const user = useSession((u) => u.user);
  const access = useAccess();
  const [view, setView] = useState<View>(LIST);
  const [returnedFromAdd, setReturnedFromAdd] = useState(false);
  const [search, setSearch] = useState("");
  const [severities, setSeverities] = useState<string[]>([]);
  // Temuan yang akan dihapus disimpan terpisah dari status buka popup, supaya isinya tidak hilang saat popup menutup.
  const [deleting, setDeleting] = useState<Finding | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["findings", project.project_id],
    queryFn: () => listFindings(project.project_id),
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteFinding(id),
    onSuccess: () => {
      setDeleteOpen(false);
      setView(LIST);
      void qc.invalidateQueries({ queryKey: ["findings", project.project_id] });
      notify.success("Finding deleted");
    },
  });

  const projectStatus = project.status?.status_name ?? "";
  const statusOpen = EDITABLE_STATUSES.includes(projectStatus);
  // Pencatatan tersedia di seluruh stage; perubahan status finding mengikuti aturan terpisah.
  const canRecord = statusOpen && canRecordFindings(access);
  const isOwner = (f: Finding) => f.pentester_id === user?.sys_user_id;
  const canEdit = (f: Finding) => statusOpen && canEditFinding(access, isOwner(f));
  // Catatan hanya ada di status "Ditutup dengan catatan"; yang boleh mengubah status juga boleh mengubah catatannya.
  const canNote = (f: Finding) => f.status === "closed_with_note" && allowedFindingStatuses(f, projectStatus, access).length > 1;
  const canDelete = (f: Finding) => ["Assessment", "Retesting"].includes(projectStatus) && canDeleteFinding(access, isOwner(f));

  const assetOf = (f: Finding) => f.asset ?? project.assets.find((a) => a.assets_id === f.asset_id);
  const assetName = (f: Finding) => assetOf(f)?.asset_name ?? `Asset ${f.asset_id}`;

  const findings = useMemo(() => data ?? [], [data]);
  const shown = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return findings
      .filter((f) => severities.length === 0 || severities.includes(toSeverityKey(f.severity)))
      .filter(
        (f) =>
          !needle ||
          [f.finding_code, f.custom_title, f.endpoint, f.asset?.asset_name ?? project.assets.find((a) => a.assets_id === f.asset_id)?.asset_name]
            .some((text) => text?.toLocaleLowerCase().includes(needle)),
      )
      .sort(compareBySeverity);
  }, [findings, search, severities, project.assets]);

  const selected = "id" in view ? findings.find((f) => f.vulna_id === view.id) : undefined;
  // Temuan yang sedang dibuka bisa hilang (dihapus orang lain); kembali ke daftar.
  const current: View = "id" in view && !selected ? LIST : view;
  const inForm = current.name === "add" || current.name === "edit" || current.name === "note";
  const toList = () => {
    setReturnedFromAdd(current.name === "add");
    setView(LIST);
  };
  const askDelete = (f: Finding) => {
    remove.reset();
    setDeleting(f);
    setDeleteOpen(true);
  };

  const actionsFor = (f: Finding): RowAction[] => [
    { label: "Details", icon: <Eye aria-hidden />, onSelect: () => setView({ name: "detail", id: f.vulna_id }) },
    ...(canEdit(f) ? [{ label: "Edit", icon: <Pencil aria-hidden />, onSelect: () => setView({ name: "edit", id: f.vulna_id }) }] : []),
    ...(canNote(f) ? [{ label: "Edit note", icon: <StickyNote aria-hidden />, onSelect: () => setView({ name: "note", id: f.vulna_id }) }] : []),
    ...(canDelete(f) ? [{ label: "Delete", icon: <Trash2 aria-hidden />, danger: true, onSelect: () => askDelete(f) }] : []),
  ];

  const statusControl = (f: Finding) => (
    <StatusSelect f={f} options={allowedFindingStatuses(f, projectStatus, access)} onNeedNote={() => setView({ name: "note", id: f.vulna_id })} />
  );

  const columns: ColumnDef<Finding>[] = [
    {
      id: "code",
      header: "Code",
      accessorFn: (f) => f.finding_code ?? "",
      cell: ({ row }) => <span className="whitespace-nowrap text-ink-muted tabular">{row.original.finding_code || "-"}</span>,
    },
    {
      id: "finding",
      header: "Finding",
      accessorFn: (f) => f.custom_title,
      cell: ({ row: { original: f } }) => (
        <span className="flex min-w-40 flex-col">
          <span className="break-words text-ink">{f.custom_title}</span>
          {f.endpoint ? <span className="break-all text-caption text-ink-muted">{f.endpoint}</span> : null}
        </span>
      ),
    },
    { id: "asset", header: "Asset", accessorFn: assetName },
    {
      id: "severity",
      header: "Severity",
      accessorFn: (f) => severityRank(toSeverityKey(f.severity)),
      cell: ({ row }) => <SeverityBadge severity={toSeverityKey(row.original.severity)} />,
    },
    {
      id: "cvss",
      header: "CVSS",
      accessorFn: (f) => f.cvss_base_score ?? -1,
      cell: ({ row }) => <span className="tabular">{cvssNumber(row.original)}</span>,
    },
    {
      id: "status",
      // Kolom tanpa sortir memakai gaya overline bawaan tabel; samakan dengan judul kolom lain.
      header: () => <span className="font-normal tracking-normal normal-case">Status</span>,
      enableSorting: false,
      cell: ({ row }) => statusControl(row.original),
    },
    {
      id: "actions",
      header: "Actions",
      meta: { srOnlyHeader: true },
      enableSorting: false,
      cell: ({ row }) => <RowActions label={`Actions for ${row.original.custom_title}`} actions={actionsFor(row.original)} />,
    },
  ];

  const title =
    current.name === "list" ? `Findings (${findings.length})`
    : current.name === "add" ? "Add finding"
    : current.name === "edit" ? "Edit finding"
    : current.name === "note" ? "Reason for closing"
    : selected!.custom_title;
  const subtitle =
    current.name === "list" || current.name === "add" ? project.project_name
    : current.name === "detail" ? [selected!.finding_code, assetName(selected!), selected!.endpoint].filter(Boolean).join(" · ")
    : [selected!.finding_code, selected!.custom_title].filter(Boolean).join(" · ");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="lg"
        // Ukurannya tetap untuk semua tampilan: isinya yang menggulung, kotaknya tidak loncat.
        className="flex h-[min(42rem,90dvh)] max-w-5xl flex-col overflow-hidden p-4 sm:p-6"
        // Escape mundur ke daftar dulu; klik di luar tidak membuang isian yang sedang diketik.
        onEscapeKeyDown={(event) => {
          if (current.name === "list") return;
          event.preventDefault();
          toList();
        }}
        onInteractOutside={(event) => {
          if (inForm) event.preventDefault();
        }}
      >
        <DialogHeader className="mb-4 min-w-0 shrink-0 gap-1">
          {current.name === "list" ? null : (
            <Button type="button" variant="quiet" size="sm" className="-ml-2.5 w-fit" leadingIcon={<ArrowLeft aria-hidden />} onClick={toList}>
              All findings
            </Button>
          )}
          <DialogTitle className="text-title-md break-words">{title}</DialogTitle>
          <DialogDescription className="text-body-sm break-words text-ink-muted">{subtitle}</DialogDescription>
        </DialogHeader>

        {/* Selain detail, seluruh isi menggulung di sini; detail menggulung per tab. */}
        {current.name === "detail" ? null : (
          <div key={current.name} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5">
            {current.name === "list" ? (
              <div className="flex min-w-0 flex-col gap-3">
                {findings.length > 0 ? (
                  <div className="flex flex-wrap gap-2" aria-label="Severity summary">
                    {SEVERITIES.map((s) => {
                      const n = findings.filter((x) => x.severity.toLowerCase() === s.toLowerCase()).length;
                      return n > 0 ? <SeverityBadge key={s} severity={toSeverityKey(s)} count={n} /> : null;
                    })}
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  {findings.length > 0 ? (
                    <>
                      <SearchInput
                        aria-label="Search findings"
                        placeholder="Search code, title or asset"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="h-8 sm:w-72"
                      />
                      <FacetFilter
                        title="Severity"
                        options={SEVERITIES.map((s) => ({
                          value: toSeverityKey(s),
                          label: SEVERITY_META[toSeverityKey(s)].label,
                          count: findings.filter((f) => toSeverityKey(f.severity) === toSeverityKey(s)).length,
                        }))}
                        selected={severities}
                        onChange={setSeverities}
                      />
                    </>
                  ) : null}
                  {canRecord ? (
                    <Button
                      type="button"
                      variant="solid"
                      className="ml-auto"
                      autoFocus={returnedFromAdd}
                      leadingIcon={<Plus aria-hidden />}
                      onClick={() => setView({ name: "add" })}
                    >
                      Add finding
                    </Button>
                  ) : null}
                </div>
                {error ? <Alert tone="error" title="Could not load findings" compact>{error.message}</Alert> : null}
                {isLoading ? (
                  <Skeleton className="h-24" />
                ) : findings.length === 0 ? (
                  <p className="text-body-sm text-ink-muted">No findings recorded yet.</p>
                ) : (
                  <DataTable
                    className="[&_td]:px-2 [&_th]:px-2"
                    columns={columns}
                    data={shown}
                    noun="findings"
                    caption={`Findings of ${project.project_name}`}
                    getRowId={(f) => String(f.vulna_id)}
                    onRowClick={(f) => setView({ name: "detail", id: f.vulna_id })}
                    getRowAriaLabel={(f) => `Open ${f.custom_title}`}
                    emptyState={<p className="p-4 text-body-sm text-ink-muted">No matching findings.</p>}
                  />
                )}
              </div>
            ) : null}

            {current.name === "add" ? <CreateFindingForm project={project} onSuccess={toList} onCancel={toList} /> : null}

            {current.name === "edit" ? (
              <EditFindingForm
                key={selected!.vulna_id}
                f={selected!}
                asset={assetOf(selected!)}
                projectStatus={projectStatus}
                onDone={() => setView({ name: "detail", id: selected!.vulna_id })}
              />
            ) : null}

            {current.name === "note" ? <NoteEditor key={selected!.vulna_id} f={selected!} onDone={toList} /> : null}
          </div>
        )}

        {current.name === "detail" ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
            <div className="flex shrink-0 flex-wrap items-center gap-3 text-body-sm">
              <SeverityBadge severity={toSeverityKey(selected!.severity)} />
              {statusControl(selected!)}
              {cvssSummary(selected!) ? <span className="text-ink-muted">{cvssSummary(selected!)}</span> : null}
            </div>
            <FindingDetailView key={selected!.vulna_id} finding={selected!} assetType={assetOf(selected!)?.asset_type} />
            <DialogFooter className="mt-0 shrink-0 flex-wrap gap-2">
              {canDelete(selected!) ? (
                <Button type="button" variant="quiet" className="mr-auto text-error" leadingIcon={<Trash2 aria-hidden />} onClick={() => askDelete(selected!)}>
                  Delete
                </Button>
              ) : null}
              <Button type="button" variant="quiet" onClick={onClose}>Close</Button>
              {canNote(selected!) ? (
                <Button type="button" leadingIcon={<StickyNote aria-hidden />} onClick={() => setView({ name: "note", id: selected!.vulna_id })}>Edit note</Button>
              ) : null}
              {canEdit(selected!) ? (
                <Button type="button" leadingIcon={<Pencil aria-hidden />} onClick={() => setView({ name: "edit", id: selected!.vulna_id })}>Edit</Button>
              ) : null}
            </DialogFooter>
          </div>
        ) : null}

        <Dialog open={deleteOpen} onOpenChange={(open) => !remove.isPending && setDeleteOpen(open)}>
          <DialogContent size="sm">
            <DialogHeader>
              <DialogTitle>Delete finding?</DialogTitle>
            </DialogHeader>
            {deleting ? (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-sm border border-border px-3 py-2">
                <span className="flex min-w-0 flex-col">
                  <span className="break-words text-title-sm text-ink">{deleting.custom_title}</span>
                  {deleting.finding_code ? <span className="text-caption text-ink-muted tabular">{deleting.finding_code}</span> : null}
                </span>
                <SeverityBadge severity={toSeverityKey(deleting.severity)} />
              </div>
            ) : null}
            <DialogDescription className="mt-3">The finding and its evidence photos will be deleted. This cannot be undone.</DialogDescription>
            {remove.error ? <Alert tone="error" title="Could not delete the finding" compact>{remove.error.message}</Alert> : null}
            <DialogFooter>
              <Button type="button" variant="quiet" disabled={remove.isPending} onClick={() => setDeleteOpen(false)}>Cancel</Button>
              <Button type="button" variant="solid" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.vulna_id)}>Delete finding</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
