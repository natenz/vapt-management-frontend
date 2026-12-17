import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createHoliday, deleteHoliday, type Holiday } from "@/entities/calendar";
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

/** Tombol "Add holiday" dan popup-nya (Tech Lead). Penugasan yang kena hanya diberi peringatan. */
export function AddHolidayButton() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => createHoliday({ date, name: name.trim() }),
    onSuccess: (h) => {
      invalidate(queryClient);
      setOpen(false);
      notify.success(
        "Holiday added",
        h.conflicts.length > 0 ? { description: `This date has ${plural(h.conflicts.length, "assignment")}. Tell the project's PM.` } : undefined,
      );
    },
  });

  const start = () => {
    setDate("");
    setName("");
    setError(null);
    add.reset();
    setOpen(true);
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
              if (!date || !name.trim()) {
                setError("Enter the holiday date and name");
                return;
              }
              setError(null);
              add.mutate();
            }}
          >
            {add.error ? (
              <Alert tone="error" title="Could not add the holiday" compact>
                {add.error.message}
              </Alert>
            ) : null}
            <Field label="Holiday date" error={error ?? undefined}>
              {(f) => <Input type="date" {...f} value={date} onChange={(e) => setDate(e.target.value)} />}
            </Field>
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
