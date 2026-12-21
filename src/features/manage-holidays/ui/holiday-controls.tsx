import { useMutation, useQueryClient } from "@tanstack/react-query";
import { differenceInCalendarDays, eachDayOfInterval, format, isWeekend } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createHoliday, deleteHoliday, type Holiday, type HolidayCreated } from "@/entities/calendar";
import { ApiError } from "@/shared/api";
import { parseDateOnly } from "@/shared/lib/date-range";
import { fmtDate } from "@/shared/lib/format";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  void qc.invalidateQueries({ queryKey: ["holidays"] });
  void qc.invalidateQueries({ queryKey: ["calendar"] });
};

/** Batas satu kali isi, supaya salah ketik tahun tidak membuat ratusan libur. */
const MAX_RANGE_DAYS = 31;

/** Satu hari apa adanya; rentang hanya hari kerjanya, karena akhir pekan sudah bukan hari kerja. */
function holidayDates(from: string, to: string): string[] {
  const start = parseDateOnly(from);
  const end = parseDateOnly(to);
  if (!start || !end || from === to) return [from];
  return eachDayOfInterval({ start, end })
    .filter((day) => !isWeekend(day))
    .map((day) => format(day, "yyyy-MM-dd"));
}

/** Server menyimpan libur per hari; hari yang sudah tercatat dilewati supaya sisanya tetap masuk. */
async function createHolidays(dates: string[], name: string) {
  const added: HolidayCreated[] = [];
  let skipped = 0;
  for (const date of dates) {
    try {
      added.push(await createHoliday({ date, name }));
    } catch (error) {
      if (dates.length > 1 && error instanceof ApiError && error.status === 409) {
        skipped++;
        continue;
      }
      if (added.length === 0) throw error;
      throw new Error(`${plural(added.length, "day")} added, then it failed: ${(error as Error).message}`);
    }
  }
  if (added.length === 0) throw new Error("All of these days are already recorded as holidays.");
  return { added, skipped };
}

/** Tombol "Add holiday" dan popup-nya (Tech Lead). Penugasan yang kena hanya diberi peringatan. */
export function AddHolidayButton() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => createHolidays(holidayDates(from, to || from), name.trim()),
    onSuccess: ({ added, skipped }) => {
      setOpen(false);
      const assignments = new Set(added.flatMap((h) => h.conflicts.map((c) => c.mandays_id))).size;
      const notes = [
        assignments > 0 ? `${added.length > 1 ? "These days have" : "This date has"} ${plural(assignments, "assignment")}. Tell the project's PM.` : "",
        skipped > 0 ? `${plural(skipped, "day")} already recorded, skipped.` : "",
      ].filter(Boolean);
      notify.success(added.length > 1 ? `${added.length} holidays added` : "Holiday added", notes.length > 0 ? { description: notes.join(" ") } : undefined);
    },
    // Sebagian hari bisa sudah masuk walau akhirnya gagal.
    onSettled: () => invalidate(queryClient),
  });

  const start = () => {
    setFrom("");
    setTo("");
    setName("");
    setError(null);
    add.reset();
    setOpen(true);
  };

  /** Pesan bila isian belum bisa dikirim, atau `null`. */
  const problem = () => {
    if (!from || !name.trim()) return "Enter the holiday date and name";
    const first = parseDateOnly(from);
    const last = parseDateOnly(to || from);
    if (!first || !last) return "Enter the holiday date and name";
    if (last < first) return "The last day must be on or after the first day";
    if (differenceInCalendarDays(last, first) >= MAX_RANGE_DAYS) return `A holiday range can be at most ${MAX_RANGE_DAYS} days`;
    if (holidayDates(from, to || from).length === 0) return "Those days are all weekends, which are already non-working days";
    return null;
  };

  return (
    <>
      <Button type="button" variant="solid" leadingIcon={<Plus />} onClick={start}>
        Add holiday
      </Button>
      <Dialog open={open} onOpenChange={(next) => !add.isPending && setOpen(next)}>
        <DialogContent size="sm" persistent>
          <DialogHeader>
            <DialogTitle>Add holiday</DialogTitle>
            <DialogDescription>It reduces every pentester's effective working days.</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const message = problem();
              setError(message);
              if (!message) add.mutate();
            }}
          >
            {add.error ? (
              <Alert tone="error" title="Could not add the holiday" compact>
                {add.error.message}
              </Alert>
            ) : null}
            {error ? (
              <Alert tone="error" title="Check the form" compact>
                {error}
              </Alert>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">{(f) => <Input type="date" {...f} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
              <Field label="To (optional)">{(f) => <Input type="date" {...f} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
            </div>
            <p className="-mt-2 text-caption text-ink-muted">Leave "To" empty for one day. In a range, weekends are skipped.</p>
            <Field label="Holiday name">
              {(f) => <Input {...f} value={name} maxLength={255} placeholder="Example: Office closure" onChange={(e) => setName(e.target.value)} />}
            </Field>
            <DialogFooter className="mt-4">
              <Button type="button" variant="quiet" disabled={add.isPending} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="solid" loading={add.isPending}>
                Add holiday
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DeleteHolidayButton({ holiday }: { holiday: Holiday }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteHoliday(holiday.holiday_id),
    onSuccess: () => {
      invalidate(queryClient);
      setOpen(false);
      notify.success("Holiday removed");
    },
  });
  return (
    <>
      <Button
        type="button"
        variant="quiet"
        size="sm"
        leadingIcon={<Trash2 />}
        aria-label={`Remove ${holiday.name}`}
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        Remove
      </Button>
      <Dialog open={open} onOpenChange={(next) => !remove.isPending && setOpen(next)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Remove holiday?</DialogTitle>
            <DialogDescription>
              {holiday.name}, {fmtDate(holiday.date)}. That day counts as a working day again.
            </DialogDescription>
          </DialogHeader>
          {remove.error ? (
            <div className="mt-4">
              <Alert tone="error" title="The holiday could not be removed" compact>
                {remove.error.message}
              </Alert>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="quiet" disabled={remove.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="solid" loading={remove.isPending} onClick={() => remove.mutate()}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
