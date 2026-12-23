import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useBlocker, useSearchParams } from "react-router";
import { listFindings, type Finding } from "@/entities/finding";
import { getProject } from "@/entities/project";
import {
  downloadReportDocx,
  getReportForm,
  getReportPdf,
  listReportParts,
  reportFileName,
  saveReportStatus,
  type PartStatus,
  type ReportFormData,
  type ReportPart,
} from "@/entities/report";
import { useFillHeight } from "@/shared/lib/use-fill-height";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Skeleton } from "@/shared/ui/skeleton";
import { buildOutline, DETAILS, findingIdOf, findingPart, OBJECTIVE, PROJECT_SUMMARY } from "../model/parts";
import { contentVersion } from "../model/preview";
import type { SaveHandle } from "../model/use-autosave";
import { DetailsPart } from "./editor/details-part";
import { FindingPart } from "./editor/finding-part";
import { PartBody } from "./editor/part-body";
import { PartStatusSelect } from "./editor/part-status";
import { ReportOutline } from "./editor/report-outline";
import { SaveStatus } from "./editor/save-status";
import { TextPart } from "./editor/text-part";
import { ReportPreview, type DownloadKind, type PreviewMode } from "./report-preview";

/** Halaman ini bisa terbuka lama, jadi datanya diambil ulang saat dibuka dan saat tabnya dilihat lagi. */
const FRESH = { staleTime: 0, refetchOnWindowFocus: true } as const;

/** Editor report: daftar isi, isian satu bagian, dan preview-nya. Bagian yang dibuka tersimpan di alamat halaman. */
export function ReportEditor({ projectId }: { projectId: number }) {
  const form = useQuery({ queryKey: ["report-form", projectId], queryFn: () => getReportForm(projectId), ...FRESH });
  const parts = useQuery({ queryKey: ["report-parts", projectId], queryFn: () => listReportParts(projectId), ...FRESH });
  const findings = useQuery({ queryKey: ["findings", projectId], queryFn: () => listFindings(projectId), ...FRESH });
  const project = useQuery({ queryKey: ["project", projectId], queryFn: () => getProject(projectId) });

  const error = (form.data ? null : form.error) ?? (parts.data ? null : parts.error);
  if (error) return <Alert tone="error" title="Report unavailable">{error.message}</Alert>;
  if (!form.data || !parts.data || findings.isPending || project.isPending) return <Skeleton className="h-96" />;
  return (
    <Workspace
      projectId={projectId}
      form={form.data}
      parts={parts.data}
      findings={findings.data}
      findingsError={findings.data ? undefined : findings.error?.message}
      projectStatus={project.data?.status?.status_name ?? ""}
    />
  );
}

type WorkspaceProps = {
  projectId: number;
  form: ReportFormData;
  parts: ReportPart[];
  findings?: Finding[];
  findingsError?: string;
  projectStatus: string;
};

const NO_FINDINGS: Finding[] = [];
const IDLE = { status: "saved" as const, message: undefined };

function Workspace({ projectId, form, parts, findings = NO_FINDINGS, findingsError, projectStatus }: WorkspaceProps) {
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<PreviewMode>("part");
  const cache = useReportCache(projectId);
  const { session, register, saveState, leaving, stay, leave, opened } = useCurrentSave();
  const { ref, height } = useFillHeight<HTMLDivElement>({ query: "(min-width: 0px)", minHeight: 560, bottomGap: 24 });

  const { assets, project } = form;
  const asset = assets.find((a) => a.assets_id === Number(params.get("asset")));
  const chapters = useMemo(
    () => buildOutline({ parts, findings, assets, assetId: asset?.assets_id, includeClosed: form.form.include_closed }),
    [parts, findings, assets, asset, form.form.include_closed],
  );
  const items = chapters.flatMap((c) => c.items);
  // Temuan yang sudah dihapus atau di luar asset yang dipilih kembali ke bagian pertama.
  const item = items.find((i) => i.part === params.get("part")) ?? items[0]!;
  const finding = findings.find((f) => f.vulna_id === findingIdOf(item.part));

  const go = (name: "part" | "asset", value: string | undefined) => {
    if ((params.get(name) ?? undefined) === value) return;
    setParams((now) => {
      if (value === undefined) now.delete(name); else now.set(name, value);
      return now;
    }, { replace: true });
  };

  const status = useMutation({
    mutationFn: async ({ part, next }: { part: string; next: PartStatus }) => {
      // Isi yang baru tersimpan membuka lagi bagian yang sudah selesai, jadi isinya dulu baru statusnya.
      if (!(await session.current?.flush() ?? true)) throw new Error("This part has changes that are not saved yet.");
      return saveReportStatus(projectId, part, next);
    },
    onSuccess: cache.part,
  });
  const download = useMutation({
    mutationFn: async (kind: DownloadKind) => {
      if (!(await session.current?.flush() ?? true)) throw new Error("This part has changes that are not saved yet.");
      const file = await (kind === "pdf" ? getReportPdf : downloadReportDocx)(projectId, { assetId: asset?.assets_id });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = reportFileName(form.form, kind, project.project_name, asset?.asset_name);
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  // Bisa milik bagian yang sudah ditinggalkan.
  const statusHere = status.variables?.part === item.part ? status : undefined;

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
          />
        </div>

        <section aria-label="Editor" className="flex min-h-0 min-w-0 flex-col overflow-clip border-border @min-[42rem]:max-h-[70dvh] @min-[56rem]:max-h-none @min-[56rem]:border-r">
          <header className="flex flex-col gap-1 border-b border-border px-5 py-3">
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 pt-1 text-title-sm wrap-break-word text-ink">
                {finding ? finding.finding_code || "Finding" : `${item.number ? `${item.number}  ` : ""}${item.name}`}
              </h3>
              <PartStatusSelect
                value={statusHere?.isPending && statusHere.variables ? statusHere.variables.next : item.status}
                disabled={status.isPending}
                onChange={(next) => status.mutate({ part: item.part, next })}
              />
            </div>
            <SaveStatus state={saveState} onRetry={() => void session.current?.flush()} />
            {statusHere?.error ? <p role="alert" className="text-caption text-error">The status was not changed: {statusHere.error.message}</p> : null}
          </header>
          <Fragment key={`${item.part} ${opened}`}>
            {item.part === DETAILS ? (
              <PartBody><DetailsPart data={form} onSaved={cache.form} register={register} /></PartBody>
            ) : finding ? (
              <FindingPart finding={finding} projectStatus={projectStatus} onSaved={cache.finding} register={register} />
            ) : (
              <PartBody formatted><TextPart projectId={projectId} part={item.part} parts={parts} onSaved={cache.part} register={register} /></PartBody>
            )}
          </Fragment>
        </section>

        <div className="flex h-[80dvh] min-h-0 min-w-0 flex-col border-t border-border @min-[42rem]:col-span-full @min-[56rem]:col-span-1 @min-[56rem]:h-auto @min-[56rem]:border-t-0 *:flex-1">
          <ReportPreview
            projectId={projectId}
            assetId={asset?.assets_id}
            part={item.part}
            mode={mode}
            onMode={setMode}
            version={contentVersion({ formRevision: form.form.revision, parts, findings, findingId: mode === "part" ? finding?.vulna_id : undefined })}
            onDownload={(kind) => download.mutate(kind)}
            downloading={download.isPending}
            downloadError={download.error?.message}
          />
        </div>
      </div>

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

/** Hasil simpanan langsung dipakai daftar isi dan preview, tanpa mengambil ulang semuanya. */
function useReportCache(projectId: number) {
  const client = useQueryClient();
  return useMemo(() => {
    const write = <T,>(key: string, update: (now: T | undefined) => T | undefined) => {
      // Jawaban yang diminta sebelum simpanan ini sudah basi.
      void client.cancelQueries({ queryKey: [key, projectId] });
      client.setQueryData<T>([key, projectId], update);
    };
    const part = (saved: ReportPart) => {
      write<ReportPart[]>("report-parts", (now = []) => (now.some((p) => p.part === saved.part) ? now.map((p) => (p.part === saved.part ? saved : p)) : [...now, saved]));
      if (saved.part === OBJECTIVE) reopen(PROJECT_SUMMARY);
    };
    /** Sama seperti di server: bagian yang selesai dibuka lagi kalau isinya berubah. */
    const reopen = (name: string) =>
      write<ReportPart[]>("report-parts", (now) => now?.map((p) => (p.part === name && p.status === "finished" ? { ...p, status: "in_progress" } : p)));
    return {
      part,
      form: (saved: ReportFormData) => {
        write<ReportFormData>("report-form", () => saved);
        reopen(DETAILS);
      },
      finding: (saved: Finding) => {
        write<Finding[]>("findings", (now) => now?.map((f) => (f.vulna_id === saved.vulna_id ? saved : f)));
        reopen(findingPart(saved.vulna_id));
      },
    };
  }, [client, projectId]);
}

/**
 * Bagian yang sedang disunting. Pindah bagian, proyek, atau halaman menyimpan dulu; kalau tidak bisa disimpan
 * (belum sah, gagal, bertabrakan), ditanyakan dulu.
 */
function useCurrentSave() {
  const session = useRef<SaveHandle>(undefined);
  const [current, setCurrent] = useState<SaveHandle>();
  const register = useCallback((next: SaveHandle | undefined) => {
    session.current = next;
    setCurrent(next);
  }, []);
  const saveState = useSyncExternalStore(
    useCallback((listener: () => void) => current?.subscribe(listener) ?? (() => {}), [current]),
    () => current?.getState() ?? IDLE,
  );

  const blocker = useBlocker(useCallback(() => Boolean(session.current?.unsaved), []));
  const [stuck, setStuck] = useState(false);
  // Naik tiap kali ketikan dibuang: bagian yang tetap terbuka dimulai lagi dari yang tersimpan.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    let active = true;
    void (session.current?.flush() ?? Promise.resolve(true)).then((saved) => {
      if (!active) return;
      if (saved) blocker.proceed(); else setStuck(true);
    });
    return () => { active = false; };
  }, [blocker]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!session.current?.unsaved) return;
      event.preventDefault();
      void session.current.flush();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return {
    session,
    register,
    saveState,
    opened,
    leaving: stuck && blocker.state === "blocked",
    stay: () => {
      setStuck(false);
      if (blocker.state === "blocked") blocker.reset();
    },
    leave: () => {
      setStuck(false);
      session.current?.discard();
      setOpened((n) => n + 1);
      if (blocker.state === "blocked") blocker.proceed();
    },
  };
}
