import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { useState } from "react";
import { fmtDate } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { DialogFooter } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";

/** Isi popup "Extra holidays": daftar di sini baru berlaku saat "Save holidays" ditekan. */
export function ExtraHolidaysForm({ initial, min, max, saving, onSave, onCancel }: {
  initial: string[]; min?: string; max?: string; saving: boolean;
  onSave: (holidays: string[]) => void; onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const last = end || start;
    if (!start || last < start || (min && start < min) || (max && last > max)) {
      setError("Pick a valid holiday range within the project period."); return;
    }
    const first = parseISO(start);
    const count = differenceInCalendarDays(parseISO(last), first) + 1;
    if (!Number.isFinite(count) || count < 1 || count > 500) {
      setError("At most 500 extra holidays."); return;
    }
    const dates = [...new Set([...value, ...Array.from({ length: count }, (_, i) => format(addDays(first, i), "yyyy-MM-dd"))])].sort();
    if (dates.length > 500) { setError("At most 500 extra holidays."); return; }
    setValue(dates); setStart(""); setEnd(""); setError(null);
  };
  return (
    <div className="mt-6 flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Holiday start">{(f) => <Input {...f} type="date" min={min} max={max} value={start} disabled={saving} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Until (optional)">{(f) => <Input {...f} type="date" min={start || min} max={max} value={end} disabled={saving} onChange={(e) => setEnd(e.target.value)} />}</Field>
      </div>
      <Button type="button" className="self-start" onClick={add} disabled={saving || !start}>Add to list</Button>
      {error ? <Alert tone="error" title="The holiday date is not valid yet" compact>{error}</Alert> : null}
      {value.length === 0 ? <p className="text-body-sm text-ink-muted">No extra holidays.</p> : null}
      <ul className="flex flex-wrap gap-2" aria-label="Extra holiday dates">
        {value.map((date) => <li key={date} className="flex items-center gap-2 rounded-sm border border-border px-2 py-1 text-caption text-ink-secondary">
          {fmtDate(date)}
          <button type="button" className="rounded-xs px-1 text-brand focus-ring" aria-label={`Remove holiday ${fmtDate(date)}`} disabled={saving} onClick={() => setValue(value.filter((d) => d !== date))}>×</button>
        </li>)}
      </ul>
      <DialogFooter className="mt-4">
        <Button type="button" variant="quiet" disabled={saving} onClick={onCancel}>Cancel</Button>
        <Button type="button" variant="solid" loading={saving} onClick={() => onSave(value)}>Save holidays</Button>
      </DialogFooter>
    </div>
  );
}
