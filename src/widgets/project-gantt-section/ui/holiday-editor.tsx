import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { useState } from "react";
import { fmtDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";

export function HolidayEditor({ value, onChange, min, max, disabled }: {
  value: string[]; onChange: (value: string[]) => void; min?: string; max?: string; disabled: boolean;
}) {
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
    onChange(dates); setStart(""); setEnd(""); setError(null);
  };
  return (
    <details className="rounded-sm border border-border p-4">
      <summary className="cursor-pointer text-body-sm text-ink focus-ring">Extra holidays ({value.length})</summary>
      <p className="mt-3 text-caption text-ink-muted">Saturdays and Sundays are empty automatically. Add holidays for all project stages, then click Save schedule.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="Holiday start">{(f) => <Input {...f} type="date" min={min} max={max} value={start} disabled={disabled} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Until (optional)">{(f) => <Input {...f} type="date" min={start || min} max={max} value={end} disabled={disabled} onChange={(e) => setEnd(e.target.value)} />}</Field>
        <Button type="button" onClick={add} disabled={disabled || !start}>Add holiday</Button>
      </div>
      {error ? <Alert tone="error" title="The holiday date is not valid yet" compact>{error}</Alert> : null}
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Extra holiday dates">
        {value.map((date) => <li key={date} className="flex items-center gap-2 rounded-sm border border-border px-2 py-1 text-caption text-ink-secondary">
          {fmtDate(date)}
          <button type="button" className="rounded-xs px-1 text-brand focus-ring" aria-label={`Remove holiday ${fmtDate(date)}`} disabled={disabled} onClick={() => onChange(value.filter((d) => d !== date))}>×</button>
        </li>)}
      </ul>
    </details>
  );
}
