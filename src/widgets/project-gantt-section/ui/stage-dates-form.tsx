import { useState } from "react";
import { projectStatusLabel } from "@/shared/lib/status-label";
import { Button } from "@/shared/ui/button";
import { DialogFooter } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import type { buildStageSchedule } from "../model/gantt-state";

export type StageDraft = ReturnType<typeof buildStageSchedule>[number];

/** Isi popup "Set stage dates". Tanggal di luar periode proyek atau terbalik tidak diterima. */
export function StageDatesForm({ initial, min, max, saving, onSave, onCancel }: {
  initial: StageDraft[]; min?: string; max?: string; saving: boolean;
  onSave: (stages: StageDraft[]) => void; onCancel: () => void;
}) {
  const [rows, setRows] = useState(initial);
  const change = (id: string, startsAt: string, endsAt: string) =>
    setRows((prev) => prev.map((s) => (s.id === id ? { ...s, startsAt, endsAt } : s)));
  return (
    <form className="mt-6 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); onSave(rows); }}>
      {rows.map((stage) => <div key={stage.id} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr]">
        <span className="self-center text-body-sm text-ink">{projectStatusLabel(stage.label)}</span>
        <Field label={`Start ${projectStatusLabel(stage.label)}`}>{(f) => <Input {...f} type="date" min={min} max={stage.endsAt} value={stage.startsAt} disabled={saving} onChange={(e) => { if (e.target.value && e.target.value <= stage.endsAt && (!min || e.target.value >= min)) change(stage.id, e.target.value, stage.endsAt); }} />}</Field>
        <Field label={`End ${projectStatusLabel(stage.label)}`}>{(f) => <Input {...f} type="date" min={stage.startsAt} max={max} value={stage.endsAt} disabled={saving} onChange={(e) => { if (e.target.value && e.target.value >= stage.startsAt && (!max || e.target.value <= max)) change(stage.id, stage.startsAt, e.target.value); }} />}</Field>
      </div>)}
      <DialogFooter className="mt-4">
        <Button type="button" variant="quiet" disabled={saving} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="solid" loading={saving}>Save dates</Button>
      </DialogFooter>
    </form>
  );
}
