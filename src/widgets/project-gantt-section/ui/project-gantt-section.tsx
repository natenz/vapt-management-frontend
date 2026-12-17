import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { parseISO } from "date-fns";
import { getProjectStatusStyle, updateProjectStages, type ProjectDetail } from "@/entities/project";
import { fmtRange } from "@/shared/lib/format";
import { workingSegments } from "@/shared/lib/work-calendar";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Gantt, type GanttGranularity, type GanttItem } from "@/shared/ui/gantt";
import { notify } from "@/shared/ui/toast";
import { buildStageSchedule } from "../model/gantt-state";
import { ExtraHolidaysForm } from "./extra-holidays-form";
import { StageDatesForm, type StageDraft } from "./stage-dates-form";
import { projectStatusLabel } from "@/shared/lib/status-label";

const STAGE_COLORS: Record<string, string> = {
  Scoping: "bg-cyan-600 text-on-brand border-cyan-300",
  Assessment: "bg-amber-600 text-on-brand border-amber-300",
  Analysis: "bg-indigo-600 text-on-brand border-indigo-300",
  "Initial Report": "bg-blue-600 text-on-brand border-blue-300",
  Remediasi: "bg-rose-600 text-on-brand border-rose-300",
  Retesting: "bg-purple-600 text-on-brand border-purple-300",
  "Final Report Drafting": "bg-fuchsia-600 text-on-brand border-fuchsia-300",
  "Final Presentation": "bg-emerald-600 text-on-brand border-emerald-300",
};

export function ProjectGanttSection({ project, canEdit = false }: { project: ProjectDetail; canEdit?: boolean }) {
  const qc = useQueryClient();
  const serverStages = useMemo(() => buildStageSchedule(project), [project]);
  const [drafts, setDrafts] = useState(serverStages);
  const holidays = useMemo(() => project.schedule_holidays ?? [], [project.schedule_holidays]);
  const [popup, setPopup] = useState<"holidays" | "dates" | null>(null);
  const [granularity, setGranularity] = useState<GanttGranularity>("day");
  const scale = { granularity, onGranularityChange: setGranularity };

  useEffect(() => {
    setDrafts(serverStages);
  }, [serverStages]);

  const hasPersistedStages = drafts.length > 0 && drafts.every((s) => s.stageId != null);
  const editable = canEdit && hasPersistedStages;
  // Hanya geseran di timeline yang menunggu "Save schedule"; isi popup langsung tersimpan.
  const dirty = useMemo(
    () => drafts.length === serverStages.length && drafts.some((s, i) => s.startsAt !== serverStages[i]?.startsAt || s.endsAt !== serverStages[i]?.endsAt),
    [drafts, serverStages],
  );

  const save = useMutation({
    mutationFn: (next: { stages: StageDraft[]; holidays: string[] }) =>
      updateProjectStages(
        project.project_id,
        next.stages.map((s) => ({
          stage_id: s.stageId!,
          owner: s.owner,
          start_date: s.startsAt,
          end_date: s.endsAt,
        })),
        next.holidays,
      ),
    onSuccess: async () => {
      // Popup baru ditutup sesudah data proyek termuat ulang, supaya tidak sempat tampil data lama.
      await qc.invalidateQueries({ queryKey: ["project", project.project_id] });
      setPopup(null);
      notify.success("8-stage schedule saved");
    },
  });

  const openPopup = (name: "holidays" | "dates") => {
    save.reset();
    setPopup(name);
  };
  const closePopup = () => {
    if (save.isPending) return;
    save.reset();
    setPopup(null);
  };

  const stageById = new Map(drafts.map((s) => [s.id, s]));
  // Label tahap di grid memakai chip pastel yang sama dengan badge status proyek
  const chipFor = (stageName: string) => {
    const { icon: Icon, className } = getProjectStatusStyle(stageName);
    return { icon: <Icon />, iconClassName: className };
  };

  const stageItems: GanttItem[] = drafts.map((s) => ({
    id: s.id,
    label: projectStatusLabel(s.label),
    ...chipFor(s.label),
    barClassName: STAGE_COLORS[s.label],
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    state: s.state,
  }));

  if (stageItems.length === 0) return null;

  const rangeStart = project.start_date?.slice(0, 10);
  const rangeEnd = project.end_date?.slice(0, 10);
  const handleStageChange = (itemId: string, startsAt: string, endsAt: string) => {
    setDrafts((prev) => prev.map((s) => (s.id === itemId ? { ...s, startsAt, endsAt } : s)));
  };

  const renderStageDetail = (item: GanttItem) => {
    const detail = stageById.get(item.id);
    return (
      <div className="flex flex-col gap-1 text-body-sm">
        <span className="font-medium text-ink">{item.label}</span>
        <span className="text-caption text-ink-muted">{fmtRange(item.startsAt, item.endsAt)}</span>
        <span className="text-caption text-ink-muted">{workingSegments(parseISO(item.startsAt), parseISO(item.endsAt), holidays).reduce((n, s) => n + s.days, 0)} working days · {item.state === "done" ? "End" : item.state === "current" ? "Active stage" : "Not finished"}</span>
        <span className="text-caption text-ink-muted">
          {detail?.source === "server"
            ? "Saved in backend"
            : detail?.source === "mandays"
              ? "Source: trx_mandays schedule"
              : "Estimated from the project period"}
        </span>
      </div>
    );
  };

  const stageGantt = (
    <div className="flex flex-col gap-3">
      {save.error && !popup ? (
        <Alert tone="error" title="Could not save the stage schedule" compact>
          {save.error.message}
        </Alert>
      ) : null}
      <Gantt
        items={stageItems}
        initialMonth={stageItems[0] ? new Date(stageItems[0].startsAt) : undefined}
        editable={editable && !save.isPending}
        skipWeekends
        holidays={holidays}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        onItemChange={handleStageChange}
        renderDetail={renderStageDetail}
        {...scale}
      />
    </div>
  );

  return (
    <section aria-labelledby="timeline" className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="timeline" className="text-title-md text-ink">Testing timeline</h2>
          <p className="mt-1 text-caption text-ink-muted">
            {editable
              ? "Schedule of the 8 project stages. Move or resize the bars, then click Save schedule."
              : "Schedule of the 8 project stages with their owners."}
          </p>
        </div>
        {editable ? (
          <span className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={dirty || save.isPending} onClick={() => openPopup("holidays")}>
              Extra holidays ({holidays.length})
            </Button>
            <Button type="button" variant="outline" disabled={dirty || save.isPending} onClick={() => openPopup("dates")}>
              Set stage dates
            </Button>
            <Button
              type="button"
              variant="quiet"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setDrafts(serverStages);
                save.reset();
              }}
            >
              Undo
            </Button>
            <Button
              type="button"
              variant="solid"
              loading={save.isPending && !popup}
              disabled={!dirty}
              onClick={() => save.mutate({ stages: drafts, holidays })}
            >
              Save schedule
            </Button>
          </span>
        ) : null}
      </div>

      <p className="text-caption text-ink-muted">A different color per stage. Weekends and extra holidays are left empty; bars continue on working days within the range. Move the end date if you need to extend it.</p>

      {editable && dirty ? <p className="text-caption text-warning">Save or undo the timeline changes first.</p> : null}
      {!editable && holidays.length ? <p className="text-caption text-ink-muted">Extra holidays: {holidays.join(", ")}</p> : null}

      {editable ? (
        <>
          <Dialog open={popup === "holidays"} onOpenChange={(open) => !open && closePopup()}>
            <DialogContent size="sm" persistent className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Extra holidays</DialogTitle>
                <DialogDescription>Added to all project stages. Saturdays and Sundays are empty automatically.</DialogDescription>
              </DialogHeader>
              {save.error ? <div className="mt-4"><Alert tone="error" title="Could not save the stage schedule" compact>{save.error.message}</Alert></div> : null}
              <ExtraHolidaysForm
                initial={holidays}
                min={rangeStart}
                max={rangeEnd}
                saving={save.isPending}
                onSave={(next) => save.mutate({ stages: drafts, holidays: next })}
                onCancel={closePopup}
              />
            </DialogContent>
          </Dialog>
          <Dialog open={popup === "dates"} onOpenChange={(open) => !open && closePopup()}>
            <DialogContent size="lg" persistent className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Set stage dates</DialogTitle>
                <DialogDescription>Start and end of each project stage.</DialogDescription>
              </DialogHeader>
              {save.error ? <div className="mt-4"><Alert tone="error" title="Could not save the stage schedule" compact>{save.error.message}</Alert></div> : null}
              <StageDatesForm
                initial={drafts}
                min={rangeStart}
                max={rangeEnd}
                saving={save.isPending}
                onSave={(next) => save.mutate({ stages: next, holidays })}
                onCancel={closePopup}
              />
            </DialogContent>
          </Dialog>
        </>
      ) : null}

      {stageGantt}
    </section>
  );
}
