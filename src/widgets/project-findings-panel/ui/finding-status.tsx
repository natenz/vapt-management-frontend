import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { changeFindingStatus, findingStatusLabel, type Finding, type FindingStatus } from "@/entities/finding";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { notify } from "@/shared/ui/toast";

export function StatusSelect({ f, options, onNeedNote }: { f: Finding; options: FindingStatus[]; onNeedNote: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (to: FindingStatus) => changeFindingStatus(f.vulna_id, to),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["findings", f.project_id] });
      notify.success("Finding status updated", { description: findingStatusLabel(r.status) });
    },
    onError: (e) => notify.info("The status cannot be changed yet", { description: e.message }),
  });
  if (options.length <= 1) {
    return <Badge variant="count">{findingStatusLabel(f.status)}</Badge>;
  }
  return (
    <select
      aria-label={`Finding status ${f.custom_title}`}
      className="h-8 rounded-sm border border-border-control bg-surface px-2.5 text-caption text-ink focus-ring"
      value={f.status}
      disabled={m.isPending}
      onChange={(e) => {
        const next = e.target.value as FindingStatus;
        if (next === f.status) return;
        // "Ditutup dengan catatan" butuh alasan dulu, jadi buka form catatan, bukan langsung simpan.
        if (next === "closed_with_note") onNeedNote();
        else m.mutate(next);
      }}
    >
      {options.map((st) => (
        <option key={st} value={st}>{findingStatusLabel(st)}</option>
      ))}
    </select>
  );
}

/** Form "Ditutup dengan catatan": alasan wajib diisi (BE juga menolak kalau kosong). */
export function NoteEditor({ f, onDone }: { f: Finding; onDone: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState(f.status_note ?? "");
  const empty = text.trim() === "";
  const save = useMutation({
    mutationFn: () => changeFindingStatus(f.vulna_id, "closed_with_note", text.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["findings", f.project_id] });
      notify.success("Finding closed with note");      onDone();
    },
    onError: (e) => notify.info("Cannot save yet", { description: e.message }),
  });
  return (
    <form
      className="flex w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) save.mutate();
      }}
    >
      <Field label="Why is this finding closed without a fix?" helper="Required. For example: the client accepts the risk, or the fix is not possible yet. At most 500 characters.">
        {(x) => <Textarea rows={3} maxLength={500} {...x} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="solid" loading={save.isPending} disabled={empty}>Save</Button>
        <Button type="button" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
