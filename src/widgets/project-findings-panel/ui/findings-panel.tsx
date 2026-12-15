import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Eye, Pencil, Plus, StickyNote, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  canAddEvidence,
  canDeleteEvidence,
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
  type Evidence,
  type Finding,
} from "@/entities/finding";
import { useAccess, useSession } from "@/entities/session";
import { ASSET_TYPE_LABEL, ASSET_TYPES, normalizeAssetType, type ProjectDetail } from "@/entities/project";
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
import { EvidenceManager } from "./evidence-manager";
import { NoteEditor, StatusSelect } from "./finding-status";

// `from` menentukan ke mana sunting dan catatan kembali: ke detail, atau modalnya ditutup.
type View =
  | { name: "add" }
  | { name: "detail"; id: number }
  | { name: "edit" | "note"; id: number; from: "list" | "detail" };

/**
 * Temuan satu proyek: daftarnya tampil di halaman; detail, tambah, sunting, dan catatan dibuka di satu
 * modal (tidak ada modal di atas modal, kecuali konfirmasi hapus).
 */
export function FindingsPanel({ project }: { project: ProjectDetail }) {
  const qc = useQueryClient();
  const user = useSession((u) => u.user);
  const access = useAccess();
  // Isi modal disimpan terpisah dari status bukanya, supaya tidak hilang saat modal menutup.
  const [view, setView] = useState<View>({ name: "add" });
  const [viewOpen, setViewOpen] = useState(false);
  // Pemicu modal, supaya fokus kembali ke sana saat ditutup.
  const opener = useRef<HTMLElement | null>(null);
  const [search, setSearch] = useState("");
  const [severities, setSeverities] = useState<string[]>([]);
  const [assetIds, setAssetIds] = useState<string[]>([]);
  const [assetTypes, setAssetTypes] = useState<string[]>([]);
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
      setViewOpen(false);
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
  // Foto evidence mengikuti hak Findings: tambah = create, hapus = delete (pentester hanya fotonya sendiri). Beda dari
  // hapus temuan, tidak dibatasi ke tahap Assessment/Retesting: BE menerimanya di semua tahap pencatatan.
  const canAddPhotos = statusOpen && canAddEvidence(access);
  const canDeletePhoto = (e: Evidence) => statusOpen && canDeleteEvidence(access, e.uploaded_by === user?.sys_user_id);

  const assetOf = (f: Finding) => f.asset ?? project.assets.find((a) => a.assets_id === f.asset_id);
  const assetName = (f: Finding) => assetOf(f)?.asset_name ?? `Asset ${f.asset_id}`;
  const assetTypeOf = (f: Finding) => normalizeAssetType(assetOf(f)?.asset_type) ?? "";

  const findings = useMemo(() => data ?? [], [data]);
  const shown = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return findings
      .filter((f) => severities.length === 0 || severities.includes(toSeverityKey(f.severity)))
      .filter((f) => assetIds.length === 0 || assetIds.includes(String(f.asset_id)))
      .filter((f) => assetTypes.length === 0 || assetTypes.includes(normalizeAssetType((f.asset ?? project.assets.find((a) => a.assets_id === f.asset_id))?.asset_type) ?? ""))
      .filter(
        (f) =>
          !needle ||
          [f.finding_code, f.custom_title, f.endpoint, f.asset?.asset_name ?? project.assets.find((a) => a.assets_id === f.asset_id)?.asset_name]
            .some((text) => text?.toLocaleLowerCase().includes(needle)),
      )
      .sort(compareBySeverity);
  }, [findings, search, severities, assetIds, assetTypes, project.assets]);

  const selected = "id" in view ? findings.find((f) => f.vulna_id === view.id) : undefined;
  // Temuan yang sedang dibuka bisa hilang (dihapus orang lain); modalnya ikut tertutup.
  const gone = "id" in view && !selected;
  const fromDetail = "from" in view && view.from === "detail";
  const open = (next: View, trigger?: HTMLElement) => {
    opener.current = trigger ?? (document.activeElement as HTMLElement | null);
    setView(next);
    setViewOpen(true);
  };
  const close = () => setViewOpen(false);
  const toDetail = () => "id" in view && setView({ name: "detail", id: view.id });
  const done = () => (fromDetail ? toDetail() : close());
  const askDelete = (f: Finding) => {
    remove.reset();
    setDeleting(f);
    setDeleteOpen(true);
  };

  const actionsFor = (f: Finding): RowAction[] => [
    { label: "Details", icon: <Eye aria-hidden />, onSelect: () => open({ name: "detail", id: f.vulna_id }) },
    ...(canEdit(f) ? [{ label: "Edit", icon: <Pencil aria-hidden />, onSelect: () => open({ name: "edit", id: f.vulna_id, from: "list" }) }] : []),
    ...(canNote(f) ? [{ label: "Edit note", icon: <StickyNote aria-hidden />, onSelect: () => open({ name: "note", id: f.vulna_id, from: "list" }) }] : []),
    ...(canDelete(f) ? [{ label: "Delete", icon: <Trash2 aria-hidden />, danger: true, onSelect: () => askDelete(f) }] : []),
  ];

  const statusControl = (f: Finding, from: "list" | "detail") => (
    <StatusSelect f={f} options={allowedFindingStatuses(f, projectStatus, access)} onNeedNote={() => open({ name: "note", id: f.vulna_id, from })} />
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
      cell: ({ row }) => statusControl(row.original, "list"),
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
    view.name === "add" ? "Add finding"
    : view.name === "edit" ? "Edit finding"
    : view.name === "note" ? "Reason for closing"
    : selected?.custom_title;
  const subtitle =
    view.name === "add" ? project.project_name
    : !selected ? ""
    : view.name === "detail" ? [selected.finding_code, assetName(selected), selected.endpoint].filter(Boolean).join(" · ")
    : [selected.finding_code, selected.custom_title].filter(Boolean).join(" · ");

  return (
    <section aria-label="Findings">
      <div className="flex min-w-0 flex-col gap-3 rounded-md border border-border bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-title-md text-ink">
            Findings <span className="text-body-sm text-ink-muted">({findings.length})</span>
          </h2>
          {canRecord ? (
            <Button type="button" variant="solid" leadingIcon={<Plus aria-hidden />} onClick={(e) => open({ name: "add" }, e.currentTarget)}>
              Add finding
            </Button>
          ) : null}
        </div>
        {findings.length > 0 ? (
          <>
            <div className="flex flex-wrap gap-2" aria-label="Severity summary">
              {SEVERITIES.map((s) => {
                const n = findings.filter((x) => x.severity.toLowerCase() === s.toLowerCase()).length;
                return n > 0 ? <SeverityBadge key={s} severity={toSeverityKey(s)} count={n} /> : null;
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
              <FacetFilter
                title="Asset"
                options={project.assets.map((a) => ({
                  value: String(a.assets_id),
                  label: a.asset_name,
                  count: findings.filter((f) => f.asset_id === a.assets_id).length,
                }))}
                selected={assetIds}
                onChange={setAssetIds}
              />
              <FacetFilter
                title="Asset type"
                options={ASSET_TYPES.filter((t) => project.assets.some((a) => normalizeAssetType(a.asset_type) === t)).map((t) => ({
                  value: t,
                  label: ASSET_TYPE_LABEL[t],
                  count: findings.filter((f) => assetTypeOf(f) === t).length,
                }))}
                selected={assetTypes}
                onChange={setAssetTypes}
              />
            </div>
          </>
        ) : null}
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
            onRowClick={(f) => open({ name: "detail", id: f.vulna_id })}
            getRowAriaLabel={(f) => `Open ${f.custom_title}`}
            emptyState={<p className="p-4 text-body-sm text-ink-muted">No matching findings.</p>}
          />
        )}
      </div>

      <Dialog open={viewOpen && !gone} onOpenChange={setViewOpen}>
        <DialogContent
          size="lg"
          // Ukurannya tetap untuk semua tampilan: isinya yang menggulung, kotaknya tidak loncat.
          className="flex h-[min(42rem,90dvh)] max-w-5xl flex-col overflow-hidden p-4 sm:p-6"
          // Escape mundur ke detail dulu bila datang dari sana; klik di luar tidak membuang isian yang sedang diketik.
          onEscapeKeyDown={(event) => {
            if (!fromDetail) return;
            event.preventDefault();
            toDetail();
          }}
          onInteractOutside={(event) => {
            if (view.name !== "detail") event.preventDefault();
          }}
          onOpenAutoFocus={(event) => {
            // Di detail, kontrol pertama adalah pilihan status yang langsung tersimpan; fokuskan kotaknya saja.
            if (view.name !== "detail") return;
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            if (!opener.current?.isConnected) return;
            event.preventDefault();
            opener.current.focus();
          }}
        >
          <DialogHeader className="mb-4 min-w-0 shrink-0 gap-1">
            {fromDetail ? (
              <Button type="button" variant="quiet" size="sm" className="-ml-2.5 w-fit" leadingIcon={<ArrowLeft aria-hidden />} onClick={toDetail}>
                Back to details
              </Button>
            ) : null}
            <DialogTitle className="text-title-md break-words">{title}</DialogTitle>
            <DialogDescription className="text-body-sm break-words text-ink-muted">{subtitle}</DialogDescription>
          </DialogHeader>

          {/* Selain detail, seluruh isi menggulung di sini; detail menggulung per tab. */}
          {view.name === "detail" ? null : (
            <div key={view.name} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5">
              {view.name === "add" ? <CreateFindingForm project={project} onSuccess={close} onCancel={close} /> : null}

              {view.name === "edit" && selected ? (
                <EditFindingForm key={selected.vulna_id} f={selected} asset={assetOf(selected)} projectStatus={projectStatus} onDone={done} />
              ) : null}

              {view.name === "note" && selected ? <NoteEditor key={selected.vulna_id} f={selected} onDone={done} /> : null}
            </div>
          )}

          {view.name === "detail" && selected ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
              <div className="flex shrink-0 flex-wrap items-center gap-3 text-body-sm">
                <SeverityBadge severity={toSeverityKey(selected.severity)} />
                {statusControl(selected, "detail")}
                {cvssSummary(selected) ? <span className="text-ink-muted">{cvssSummary(selected)}</span> : null}
              </div>
              <FindingDetailView
                key={selected.vulna_id}
                finding={selected}
                assetType={assetOf(selected)?.asset_type}
                evidence={<EvidenceManager finding={selected} canAdd={canAddPhotos} canDelete={canDeletePhoto} />}
              />
              <DialogFooter className="mt-0 shrink-0 flex-wrap gap-2">
                {canDelete(selected) ? (
                  <Button type="button" variant="quiet" className="mr-auto text-error" leadingIcon={<Trash2 aria-hidden />} onClick={() => askDelete(selected)}>
                    Delete
                  </Button>
                ) : null}
                <Button type="button" variant="quiet" onClick={close}>Close</Button>
                {canNote(selected) ? (
                  <Button type="button" leadingIcon={<StickyNote aria-hidden />} onClick={() => setView({ name: "note", id: selected.vulna_id, from: "detail" })}>
                    Edit note
                  </Button>
                ) : null}
                {canEdit(selected) ? (
                  <Button type="button" leadingIcon={<Pencil aria-hidden />} onClick={() => setView({ name: "edit", id: selected.vulna_id, from: "detail" })}>
                    Edit
                  </Button>
                ) : null}
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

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
    </section>
  );
}
