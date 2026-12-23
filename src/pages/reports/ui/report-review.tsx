import { MessageSquare } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { cn } from "@/shared/lib/cn";
import { plural } from "@/shared/lib/plural";
import { useFillHeight } from "@/shared/lib/use-fill-height";
import { Button } from "@/shared/ui/button";
import { openCounts } from "../model/comments";
import { buildOutline, DETAILS, partLabel } from "../model/parts";
import { contentVersion } from "../model/preview";
import { useReportDownload } from "../model/use-report-download";
import { CommentsPanel } from "./comments/comments-panel";
import { ReportOutline } from "./editor/report-outline";
import { ReportPreview } from "./report-preview";
import type { ReportData } from "./report-screen";

/** Layar baca untuk Project Manager dan Tech Lead: seluruh report, unduh, dan komentar. Tidak ada yang bisa diedit. */
export function ReportReview({ projectId, form, parts, findings, findingsError, comments, commentsError, access, cache }: ReportData) {
  const [params, setParams] = useSearchParams();
  const asked = params.get("part");
  const [selected, setSelected] = useState(asked ?? DETAILS);
  const [goTo, setGoTo] = useState(asked ? { part: asked } : undefined);
  const [request, setRequest] = useState<{ part: string }>();
  const { ref, height } = useFillHeight<HTMLDivElement>({ query: "(min-width: 0px)", minHeight: 560, bottomGap: 24 });

  const { assets } = form;
  const asset = assets.find((a) => a.assets_id === Number(params.get("asset")));
  const chapters = useMemo(
    () => buildOutline({ parts, findings, assets, assetId: asset?.assets_id, includeClosed: form.form.include_closed }),
    [parts, findings, assets, asset, form.form.include_closed],
  );
  const items = useMemo(() => chapters.flatMap((c) => c.items), [chapters]);
  const current = items.some((i) => i.part === selected) ? selected : DETAILS;
  const counts = useMemo(() => openCounts(comments), [comments]);
  const labels = new Map(items.map((i) => [i.part, partLabel(i)]));
  const download = useReportDownload(form, asset);

  const go = (part: string) => {
    setSelected(part);
    setGoTo({ part });
  };

  return (
    <div className="@container">
      <div
        ref={ref}
        style={{ "--review-height": height ? `${height}px` : "80dvh" } as React.CSSProperties}
        className="grid grid-cols-1 overflow-clip rounded-md border border-border bg-surface @min-[48rem]:h-(--review-height) @min-[48rem]:grid-cols-[minmax(0,1fr)_19rem] @min-[62rem]:grid-cols-[14.5rem_minmax(0,1fr)_20rem] @min-[76rem]:grid-cols-[16.5rem_minmax(0,1fr)_22rem]"
      >
        {/* Di layar sempit tempatnya untuk dokumen; bagian dipilih lewat kotak komentarnya. */}
        <div className="hidden min-h-0 min-w-0 flex-col border-r border-border @min-[62rem]:flex">
          <ReportOutline
            chapters={chapters}
            assets={assets}
            assetId={asset?.assets_id}
            onAsset={(id) => setParams((now) => {
              if (id === undefined) now.delete("asset"); else now.set("asset", String(id));
              return now;
            }, { replace: true })}
            selected={current}
            onSelect={go}
            findingsError={findingsError}
            openComments={counts}
          />
        </div>
        <div className="flex h-[70dvh] min-h-0 min-w-0 flex-col *:flex-1 @min-[48rem]:h-auto">
          <ReportPreview
            projectId={projectId}
            assetId={asset?.assets_id}
            version={contentVersion({ formRevision: form.form.revision, parts, findings })}
            onDownload={(kind) => download.mutate(kind)}
            downloading={download.isPending}
            downloadError={download.error?.message}
            parts={{
              items,
              goTo,
              onRead: setSelected,
              action: access.canComment || comments.length > 0 ? (part) => {
                const n = counts.get(part) ?? 0;
                const label = labels.get(part);
                if (n === 0 && !access.canComment) return null;
                return (
                  <Button
                    type="button"
                    size="sm"
                    variant="quiet"
                    className={cn("shadow-float", n > 0 ? "bg-ink text-bg hover:bg-ink-secondary hover:text-bg" : "bg-surface text-ink")}
                    leadingIcon={<MessageSquare aria-hidden />}
                    aria-label={n > 0 ? `${plural(n, "open comment")} on ${label}` : `Comment on ${label}`}
                    onClick={() => {
                      setSelected(part);
                      setRequest({ part });
                    }}
                  >
                    {n > 0 ? `${n} open` : "Comment"}
                  </Button>
                );
              } : undefined,
            }}
          />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col border-t border-border *:flex-1 @min-[48rem]:border-t-0 @min-[48rem]:border-l">
          <CommentsPanel
            projectId={projectId}
            items={items}
            comments={comments}
            error={commentsError}
            canComment={access.canComment}
            selected={current}
            onOpen={go}
            onSaved={cache.comment}
            request={request}
          />
        </div>
      </div>
    </div>
  );
}
