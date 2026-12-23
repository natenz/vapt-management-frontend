import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { saveReportStatus, type PartStatus } from "@/entities/report";
import { cn } from "@/shared/lib/cn";
import { useFillHeight } from "@/shared/lib/use-fill-height";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { openCounts } from "../model/comments";
import { buildOutline, DETAILS, findingIdOf, findingPart } from "../model/parts";
import { contentVersion } from "../model/preview";
import { useCurrentSave } from "../model/use-current-save";
import { useReportDownload } from "../model/use-report-download";
import { PartComments } from "./comments/part-comments";
import { AddFindingDialog } from "./editor/add-finding-dialog";
import { DetailsPart } from "./editor/details-part";
import { FindingPart } from "./editor/finding-part";
import { PartBody } from "./editor/part-body";
import { PartStatusSelect, PartStatusText } from "./editor/part-status";
import { ReportOutline } from "./editor/report-outline";
import { SaveStatus } from "./editor/save-status";
import { TextPart } from "./editor/text-part";
import { ReportPreview, type PreviewMode } from "./report-preview";
import type { ReportData } from "./report-screen";
import { Segmented } from "./segmented";

/** Editor report: daftar isi, isian satu bagian, dan preview-nya. Bagian yang dibuka tersimpan di alamat halaman. */
export function ReportEditor({ projectId, form, parts, findings, findingsError, comments, commentsError, project, access, cache }: ReportData) {
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<PreviewMode>("part");
  /** Bagian yang komentarnya sedang dibuka; pindah bagian kembali ke isiannya. */
  const [commenting, setCommenting] = useState<string>();
  const [drafts] = useState(() => new Map<string, string>());
  const [adding, setAdding] = useState(false);
  const { session, register, saveState, leaving, stay, leave, opened } = useCurrentSave();
  const { ref, height } = useFillHeight<HTMLDivElement>({ query: "(min-width: 0px)", minHeight: 560, bottomGap: 24 });

  const { assets } = form;
  const asset = assets.find((a) => a.assets_id === Number(params.get("asset")));
  const chapters = useMemo(
    () => buildOutline({ parts, findings, assets, assetId: asset?.assets_id, includeClosed: form.form.include_closed }),
    [parts, findings, assets, asset, form.form.include_closed],
  );
  const items = chapters.flatMap((c) => c.items);
  // Temuan yang sudah dihapus atau di luar asset yang dipilih kembali ke bagian pertama.
  const item = items.find((i) => i.part === params.get("part")) ?? items[0]!;
  const finding = findings.find((f) => f.vulna_id === findingIdOf(item.part));
  const editable = access.canEdit(item);
  const counts = useMemo(() => openCounts(comments), [comments]);

  const go = (name: "part" | "asset", value: string | undefined) => {
    if ((params.get(name) ?? undefined) === value) return;
    if (name === "part") setCommenting(undefined);
    setParams((now) => {
      if (value === undefined) now.delete(name); else now.set(name, value);
      return now;
    }, { replace: true });
  };

  const save = async () => await session.current?.flush() ?? true;
  const status = useMutation({
    mutationFn: async ({ part, next }: { part: string; next: PartStatus }) => {
      // Isi yang baru tersimpan membuka lagi bagian yang sudah selesai, jadi isinya dulu baru statusnya.
      if (!(await save())) throw new Error("This part has changes that are not saved yet.");
      return saveReportStatus(projectId, part, next);
    },
    onSuccess: cache.part,
  });
  const download = useReportDownload(form, asset, save);
  // Bisa milik bagian yang sudah ditinggalkan.
  const statusHere = status.variables?.part === item.part ? status : undefined;
  const showComments = !editable || commenting === item.part;
  const thread = (
    <PartComments
      projectId={projectId}
      part={item.part}
      comments={comments.filter((c) => c.part === item.part)}
      error={commentsError}
      canComment={access.canComment}
      onSaved={cache.comment}
      drafts={drafts}
    />
  );

  return (
    <div className="@container">
      <div
        ref={ref}
        style={{ "--editor-height": height ? `${height}px` : "80dvh" } as React.CSSProperties}
        className="grid grid-cols-1 overflow-clip rounded-md border border-border bg-surface @min-[42rem]:grid-cols-[13.5rem_minmax(0,1fr)] @min-[56rem]:h-(--editor-height) @min-[56rem]:grid-cols-[13.5rem_minmax(0,6fr)_minmax(0,7fr)] @min-[72rem]:grid-cols-[16.5rem_minmax(0,6fr)_minmax(0,7fr)]"
      >
        <div className="flex max-h-[26rem] min-h-0 min-w-0 flex-col border-border border-b @min-[42rem]:border-b-0 @min-[42rem]:max-h-[70dvh] @min-[42rem]:border-r @min-[56rem]:max-h-none">
          <ReportOutline
            chapters={chapters}
            assets={assets}
            assetId={asset?.assets_id}
            onAsset={(id) => go("asset", id === undefined ? undefined : String(id))}
            selected={item.part}
            onSelect={(part) => go("part", part)}
            findingsError={findingsError}
            openComments={counts}
            editable={access.whole ? undefined : access.canEdit}
            onAddFinding={access.whole && project && !findingsError ? () => setAdding(true) : undefined}
          />
        </div>

        <section aria-label="Editor" className="flex min-h-0 min-w-0 flex-col overflow-clip border-border @min-[42rem]:max-h-[70dvh] @min-[56rem]:max-h-none @min-[56rem]:border-r">
          <header className="flex flex-col gap-1 border-b border-border px-5 py-3">
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 pt-1 text-title-sm wrap-break-word text-ink">
                {finding ? finding.finding_code || "Finding" : `${item.number ? `${item.number}  ` : ""}${item.name}`}
              </h3>
              {editable ? (
                <PartStatusSelect
                  value={statusHere?.isPending && statusHere.variables ? statusHere.variables.next : item.status}
                  disabled={status.isPending}
                  onChange={(next) => status.mutate({ part: item.part, next })}
                />
              ) : <PartStatusText value={item.status} />}
            </div>
            {editable ? (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <SaveStatus state={saveState} onRetry={() => void session.current?.flush()} />
                <Segmented
                  label="Show"
                  value={showComments ? "comments" : "edit"}
                  options={[["edit", "Edit"], ["comments", `Comments (${counts.get(item.part) ?? 0})`]]}
                  onChange={(tab) => setCommenting(tab === "comments" ? item.part : undefined)}
                />
              </div>
            ) : null}
            {statusHere?.error ? <p role="alert" className="text-caption text-error">The status was not changed: {statusHere.error.message}</p> : null}
          </header>
          {editable ? (
            // Tetap terpasang di balik komentar, supaya ketikan yang belum tersimpan tidak hilang.
            <div key={`${item.part} ${opened}`} className={cn("flex min-h-0 flex-1 flex-col", showComments && "hidden")}>
              {item.part === DETAILS ? (
                <PartBody><DetailsPart data={form} onSaved={cache.form} register={register} /></PartBody>
              ) : finding ? (
                <FindingPart
                  finding={finding}
                  projectStatus={project?.status?.status_name ?? ""}
                  onSaved={cache.finding}
                  register={register}
                  canArrangePhotos={access.whole}
                  visible={!showComments}
                />
              ) : (
                <PartBody formatted><TextPart projectId={projectId} part={item.part} parts={parts} onSaved={cache.part} register={register} /></PartBody>
              )}
            </div>
          ) : null}
          {showComments ? (
            <PartBody key={`comments ${item.part}`}>
              {editable ? null : <LockedNotice finder={finding ? finding.pentester?.profile?.full_name || finding.pentester?.username || "another pentester" : undefined} canComment={access.canComment} />}
              {thread}
            </PartBody>
          ) : null}
        </section>

        <div className="flex h-[80dvh] min-h-0 min-w-0 flex-col border-t border-border @min-[42rem]:col-span-full @min-[56rem]:col-span-1 @min-[56rem]:h-auto @min-[56rem]:border-t-0 *:flex-1">
          <ReportPreview
            projectId={projectId}
            assetId={asset?.assets_id}
            editing={{ part: item.part, mode, onMode: setMode }}
            version={contentVersion({ formRevision: form.form.revision, parts, findings, findingId: mode === "part" ? finding?.vulna_id : undefined })}
            onDownload={(kind) => download.mutate(kind)}
            downloading={download.isPending}
            downloadError={download.error?.message}
          />
        </div>
      </div>

      {project ? (
        <AddFindingDialog
          project={project}
          assets={assets}
          assetId={asset?.assets_id}
          open={adding}
          onClose={() => setAdding(false)}
          onAdded={(added) => {
            cache.finding(added);
            setAdding(false);
            setCommenting(undefined);
            setParams((now) => {
              if (now.get("asset") !== String(added.asset_id)) now.delete("asset");
              now.set("part", findingPart(added.vulna_id));
              return now;
            }, { replace: true });
          }}
        />
      ) : null}

      <Dialog open={leaving} onOpenChange={(open) => { if (!open) stay(); }}>
        <DialogContent
          size="sm"
          // Enter yang terlanjur ditekan tidak membuang ketikan.
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
        >
          <DialogHeader><DialogTitle>Leave without saving?</DialogTitle></DialogHeader>
          <DialogDescription className="mt-3">
            {saveState.status === "conflict"
              ? "Someone else changed this at the same time, and you have not chosen which text to keep."
              : `Your last change is not saved. ${saveState.message ?? ""}`}
          </DialogDescription>
          <DialogFooter>
            <Button type="button" variant="quiet" onClick={leave}>Leave without saving</Button>
            <Button type="button" variant="solid" onClick={stay}>Stay</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Kenapa bagian ini tidak bisa diedit, dan apa yang bisa dilakukan. `finder` = penemu temuannya. */
function LockedNotice({ finder, canComment }: { finder?: string; canComment: boolean }) {
  return (
    <p className="mb-5 flex items-start gap-3 rounded-md bg-surface-subtle p-3 text-body-sm text-ink-secondary">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {finder ? `Found by ${finder}. Only ${finder} and the Technical Writer edit this finding.` : "Only the Technical Writer edits this part."}
        {canComment ? " If something is wrong, leave a comment." : ""}
      </span>
    </p>
  );
}
