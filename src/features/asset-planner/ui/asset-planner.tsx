import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  addResources,
  assetIdentity,
  assetTypeLabel,
  createAsset,
  createMandays,
  deleteAsset,
  deleteMandays,
  removeResource,
  updateAsset,
  updateMandays,
  type ProjectDetail,
} from "@/entities/project";
import { listUsers } from "@/entities/user";
import {
  allocate,
  budgetError,
  buildOps,
  CommitError,
  fromServer,
  newKey,
  num,
  runOps,
  totalAssetMandays,
  validate,
  type DraftAsset,
} from "../model/asset-plan";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { RowActions } from "@/shared/ui/row-actions";
import { notify } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import { plural } from "@/shared/lib/plural";
import { AssetDialog, type PentesterPerson } from "./asset-dialog";
import { hasRole } from "@/entities/user";
import { WriterDialog } from "./writer-dialog";

const fmt = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : "-");

const shortDate = (iso: string) =>
  iso ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(`${iso}T00:00:00`)) : "?";

/**
 * Perencanaan aset + assign pentester. Daftar menampilkan data server; tambah, ubah, hapus, dan Technical Writer
 * lewat popup yang langsung menyimpan. Mandays tiap pentester = mandays aset dibagi jumlah pentester (bisa manual).
 */
export function AssetPlanner({
  project,
  canAssign,
  canAdd = true,
  canEdit = true,
  canDelete = true,
  canReschedule = true,
  canUnassign = true,
}: {
  project: ProjectDetail;
  canAssign: boolean;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  /** Ubah mandays dan jadwal penugasan yang sudah tersimpan. */
  canReschedule?: boolean;
  /** Lepas penugasan dan anggota tim yang sudah tersimpan. */
  canUnassign?: boolean;
}) {
  const qc = useQueryClient();
  const server = useMemo(() => fromServer(project), [project]);
  const serverTw = useMemo(
    () =>
      project.resources
        // Yang juga pentester dikelola sebagai pentester, supaya melepas writer tidak melepas penugasannya.
        .filter((r) => hasRole(r.user?.sys_user, "technical_writer") && !hasRole(r.user?.sys_user, "pentester"))
        .map((r) => ({ resourceId: r.resource_id, userId: r.user_id, name: r.user?.full_name ?? `User ${r.user_id}` })),
    [project.resources],
  );
  const serverTwIds = useMemo(() => serverTw.map((t) => t.userId), [serverTw]);

  const writers = useQuery({
    queryKey: ["users", "technical_writer"],
    queryFn: () => listUsers({ role: "technical_writer", limit: 100 }),
    enabled: canAssign,
  });

  const pentesters = useQuery({
    queryKey: ["users", "pentester"],
    queryFn: () => listUsers({ role: "pentester", limit: 100 }),
    enabled: canAssign,
  });

  const people = useMemo<PentesterPerson[]>(() => {
    const map = new Map<number, PentesterPerson>();

    // 1. Masukkan semua pentester dari katalog sistem (listUsers)
    for (const u of pentesters.data ?? []) {
      if (u.sys_user_id) {
        const fullName = u.profile?.full_name?.trim();
        map.set(u.sys_user_id, {
          sys_user_id: u.sys_user_id,
          userId: u.profile?.user_id,
          name: fullName || u.username || `Pentester ${u.sys_user_id}`,
        });
      }
    }

    // 2. Gabungkan atau lengkapi dengan yang ada di project.resources
    for (const r of project.resources) {
      const isPentester =
        hasRole(r.user?.sys_user, "pentester") ||
        map.has(r.user?.sys_user?.sys_user_id ?? 0) ||
        map.has(r.user?.sys_user_id ?? 0);

      const sysId = r.user?.sys_user?.sys_user_id ?? r.user?.sys_user_id;
      if (isPentester && sysId) {
        const existing = map.get(sysId);
        const name =
          r.user?.full_name?.trim() ||
          r.user?.sys_user?.profile?.full_name?.trim() ||
          r.user?.sys_user?.username ||
          existing?.name ||
          `User ${r.user_id}`;

        map.set(sysId, {
          sys_user_id: sysId,
          userId: r.user_id ?? r.user?.user_id ?? existing?.userId,
          name,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [pentesters.data, project.resources]);
  const nameOf = (id: number | null) => {
    const u = people.find((x) => x.sys_user_id === id);
    return u?.name ?? "";
  };
  // Anggota tim yang sudah masuk sebagai pentester tidak ditawarkan lagi sebagai writer.
  const twCatalog = (writers.data ?? []).filter(
    (u) =>
      u.profile?.user_id != null &&
      (serverTwIds.includes(u.profile.user_id) || !project.resources.some((r) => r.user_id === u.profile!.user_id)),
  );
  // Pilihan di popup writer: yang sudah tersimpan plus yang masih bisa ditambahkan.
  const writerChoices = [
    ...serverTw.map((t) => ({ userId: t.userId, name: t.name })),
    ...twCatalog
      .filter((u) => !serverTwIds.includes(u.profile!.user_id))
      .map((u) => ({ userId: u.profile!.user_id, name: u.profile!.full_name ?? u.username })),
  ];

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["project", project.project_id] }),
      qc.invalidateQueries({ queryKey: ["projects"] }),
      qc.invalidateQueries({ queryKey: ["workload"] }),
    ]);

  const range = { start: project.start_date?.slice(0, 10) ?? "", end: project.end_date?.slice(0, 10) ?? "" };
  // Popup aset: null = tertutup. `before` = isi aset saat popup dibuka; yang disimpan hanya selisih terhadapnya.
  const [editing, setEditing] = useState<{ draft: DraftAsset; before: DraftAsset | null } | null>(null);
  // Simpan yang berhenti di tengah jalan: popup ditutup dan penjelasannya tampil di halaman.
  const [failure, setFailure] = useState<string | null>(null);

  const withDraft = (d: DraftAsset) =>
    server.some((x) => x.key === d.key) ? server.map((x) => (x.key === d.key ? d : x)) : [...server, d];
  const checkDraft = (d: DraftAsset) => {
    const own = validate([d], { start: project.start_date, end: project.end_date }, server, 0, d.key)[d.key] ?? [];
    const next = withDraft(d);
    const over = budgetError(next, project.projected_mandays);
    // Proyek yang sudah kelebihan (jatahnya diturunkan Tech Lead) tetap boleh dikurangi satu per satu.
    return over && totalAssetMandays(next) > totalAssetMandays(server) + 1e-9 ? [...own, over] : own;
  };

  const saveAsset = useMutation({
    mutationFn: async ({ draft, before }: { draft: DraftAsset; before: DraftAsset | null }) => {
      // Pentester yang di-assign namun belum ada di project.resources didaftarkan dulu.
      const members = new Set(project.resources.map((r) => r.user?.sys_user?.sys_user_id ?? r.user?.sys_user_id));
      const toJoin = draft.pentesters
        .filter((p) => p.pentesterId && !members.has(p.pentesterId))
        .flatMap((p) => people.find((x) => x.sys_user_id === p.pentesterId)?.userId ?? []);
      if (toJoin.length > 0) await addResources(project.project_id, toJoin);

      await runOps(buildOps(before ? [before] : [], [draft]), {
        createAsset: (b) => createAsset(project.project_id, b),
        updateAsset: (id, b) => updateAsset(id, b),
        deleteAsset,
        createMandays: (assetId, b) => createMandays(project.project_id, { asset_id: assetId, status: "planned", ...b }),
        updateMandays: (id, b) => updateMandays(id, b),
        deleteMandays,
      });
    },
    onSuccess: async () => {
      // Popup baru ditutup sesudah data proyek termuat ulang, supaya daftar tidak sempat menampilkan data lama.
      await refresh();
      setEditing(null);
      notify.success("Asset saved");
    },
    onError: (e) => {
      void refresh();
      // Sebagian sudah tersimpan: menyimpan ulang popup yang sama bisa membuat asset dobel, jadi popupnya ditutup.
      if (e instanceof CommitError && e.done > 0) {
        setEditing(null);
        setFailure(`${e.message} Stopped at step ${e.done + 1} of ${e.total}; ${plural(e.done, "earlier change is", "earlier changes are")} already saved and now show in the list. Open the asset again and fill in the unsaved part.`);
      }
    },
  });

  // Berubah di server sesudah popup dibuka (orang lain): menyimpan akan menimpanya.
  const current = editing?.before ? server.find((x) => x.id === editing.before!.id) : undefined;
  const stale = Boolean(editing?.before && !saveAsset.isPending && (!current || buildOps([editing.before], [current]).length > 0));

  const openAsset = (next: { draft: DraftAsset; before: DraftAsset | null }) => {
    saveAsset.reset();
    setFailure(null);
    setEditing(next);
  };
  const addAsset = () =>
    openAsset({ draft: { key: newKey(), name: "", type: "web", domain: "", ip: "", mandays: "", pentesters: [] }, before: null });
  const editAsset = (a: DraftAsset) => openAsset({ draft: { ...a, pentesters: a.pentesters.map((r) => ({ ...r })) }, before: a });

  const [deleting, setDeleting] = useState<DraftAsset | null>(null);
  const removeAsset = useMutation({
    mutationFn: (id: number) => deleteAsset(id),
    onSuccess: async () => {
      await refresh();
      setDeleting(null);
      notify.success("Asset deleted");
    },
  });

  // Popup writer menyimpan selisih terhadap isinya saat dibuka, jadi perubahan orang lain tidak dibalikkan.
  const [writersAtOpen, setWritersAtOpen] = useState<number[] | null>(null);
  const saveWriters = useMutation({
    mutationFn: async (selected: number[]) => {
      const opened = writersAtOpen ?? [];
      const toAdd = selected.filter((id) => !opened.includes(id) && !serverTwIds.includes(id));
      if (toAdd.length > 0) await addResources(project.project_id, toAdd);
      for (const t of serverTw.filter((t) => opened.includes(t.userId) && !selected.includes(t.userId))) {
        await removeResource(project.project_id, t.resourceId);
      }
    },
    onSuccess: async () => {
      await refresh();
      setWritersAtOpen(null);
      notify.success("Technical Writer saved");
    },
    onError: () => void refresh(),
  });

  const projected = project.projected_mandays;
  const used = totalAssetMandays(server);
  const overBudget = budgetError(server, projected) !== null;
  const hasMissing = server.some((a) => a.pentesters.length === 0);
  const canDeleteSavedAssets = ["Draft", "Scoping"].includes(project.status?.status_name ?? "");

  return (
    <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6" aria-labelledby="planner">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="planner" className="text-title-md text-ink">
            Assets and pentester assignments
          </h2>
          <p className="text-body-sm text-ink-muted">
            Fill in assets and their mandays.{" "}
            {canAssign
              ? "Add pentesters under each asset; their mandays are split evenly from the asset mandays. "
              : ""}
            Pentester mandays can be changed manually (the total cannot exceed the asset mandays); leave empty for automatic.
          </p>
        </div>
        {canAdd ? (
          <Button type="button" variant="solid" leadingIcon={<Plus />} onClick={addAsset}>
            Add asset
          </Button>
        ) : null}
      </div>

      {projected > 0 ? (
        <p className={cn("rounded-sm border px-3 py-2 text-body-sm tabular", overBudget ? "border-error text-error" : "border-border text-ink-secondary")} role={overBudget ? "alert" : undefined}>
          Projected mandays: <strong>{fmt(projected)} md</strong> · used by assets: <strong>{fmt(used)} md</strong> ·{" "}
          {overBudget ? `over by ${fmt(used - projected)} md, reduce asset mandays` : `${fmt(projected - used)} md left`}
        </p>
      ) : (
        <p className="text-caption text-ink-muted">Projected mandays are not set, so total asset mandays are not limited yet.</p>
      )}

      {failure ? (
        <Alert tone="error" title="Saving stopped" compact>
          {failure}
        </Alert>
      ) : null}

      {server.length === 0 ? (
        <p className="text-body-sm text-ink-muted">{canAdd ? 'No assets yet. Press "Add asset".' : "No assets yet."}</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Assets under test">
          {server.map((a, idx) => {
            const md = num(a.mandays);
            const alloc = allocate(md > 0 ? md : 0, a.pentesters);
            const label = a.name.trim() || `Asset ${idx + 1}`;
            const actions = [
              ...(canEdit || canAssign ? [{ label: "Edit", icon: <Pencil aria-hidden />, onSelect: () => editAsset(a) }] : []),
              ...(canDelete && canDeleteSavedAssets
                ? [{ label: "Delete", icon: <Trash2 aria-hidden />, danger: true, onSelect: () => { removeAsset.reset(); setDeleting(a); } }]
                : []),
            ];
            return (
              <li key={a.key} className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-title-sm text-ink">{label}</span>
                    <span className="text-body-sm text-ink-muted">
                      {assetTypeLabel(a.type)} · {assetIdentity({ asset_type: a.type, attributes: a.attributes, domain: a.domain, ip_address: a.ip })}
                    </span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="mr-2 text-body-sm text-ink-secondary tabular">{fmt(md)} md</span>
                    <RowActions label={a.name ? `Actions for asset ${a.name}` : "Actions for new asset"} actions={actions} />
                  </span>
                </div>
                {canAssign ? (
                  a.pentesters.length === 0 ? (
                    <p className="text-caption text-warning">No pentester yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-1.5 border-t border-border pt-3" aria-label={`Pentester ${label}`}>
                      {a.pentesters.map((r, i) => (
                        <li key={r.key} className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
                          <span className="text-ink">{nameOf(r.pentesterId) || "No pentester selected"}</span>
                          <span className="flex items-center gap-3 text-caption text-ink-muted tabular">
                            <span className="inline-flex items-center gap-1">
                              <CalendarRange className="size-3.5" aria-hidden />
                              {shortDate(r.start)} – {shortDate(r.end)}
                            </span>
                            <span className="text-ink-secondary">
                              {fmt(r.md.trim() ? num(r.md) : (alloc.shares[i] ?? NaN))} md
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <AssetDialog
        initial={editing?.draft ?? null}
        isNew={!editing?.before}
        canAssign={canAssign}
        canEditAsset={canEdit}
        canReschedule={canReschedule}
        canUnassign={canUnassign}
        people={people}
        defaultRange={range}
        projectId={project.project_id}
        check={checkDraft}
        onSave={(draft) => editing && saveAsset.mutate({ draft, before: editing.before })}
        onClose={() => setEditing(null)}
        saving={saveAsset.isPending}
        saveError={saveAsset.error?.message ?? null}
        stale={stale}
      />

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && !removeAsset.isPending && setDeleting(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete asset?</DialogTitle>
            <DialogDescription>{deleting?.name} and its pentester assignments are deleted.</DialogDescription>
          </DialogHeader>
          {removeAsset.error ? (
            <div className="mt-4">
              <Alert tone="error" title="Could not delete the asset" compact>{removeAsset.error.message}</Alert>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="quiet" disabled={removeAsset.isPending} onClick={() => setDeleting(null)}>Cancel</Button>
            <Button type="button" variant="solid" loading={removeAsset.isPending} onClick={() => deleting?.id != null && removeAsset.mutate(deleting.id)}>Delete asset</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canAssign ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-subtle p-4">
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-overline text-ink-muted uppercase">Technical Writer</span>
            {serverTw.length === 0 ? (
              <span className="text-body-sm text-ink-muted">No Technical Writer yet</span>
            ) : (
              <span className="flex flex-wrap gap-2">
                {serverTw.map((t) => (
                  <span key={t.userId} className="rounded-sm border border-border bg-surface px-2.5 py-1 text-body-sm text-ink">{t.name}</span>
                ))}
              </span>
            )}
          </div>
          <Button type="button" variant="outline" aria-label="Edit Technical Writer" leadingIcon={<Pencil />} onClick={() => { saveWriters.reset(); setWritersAtOpen(serverTwIds); }}>
            Edit
          </Button>
        </div>
      ) : null}
      {writersAtOpen ? (
        <WriterDialog
          writers={writerChoices}
          initial={writersAtOpen}
          canUnassign={canUnassign}
          saving={saveWriters.isPending}
          saveError={saveWriters.error?.message ?? null}
          onSave={(selected) => saveWriters.mutate(selected)}
          onClose={() => setWritersAtOpen(null)}
        />
      ) : null}

      {canAssign && server.length > 0 && hasMissing ? (
        <p className="text-caption text-ink-muted">
          Every asset needs at least 1 pentester before the project can enter the Pentest stage.
        </p>
      ) : null}
    </section>
  );
}
