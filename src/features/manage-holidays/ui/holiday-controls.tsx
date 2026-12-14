import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createHoliday, deleteHoliday, type Holiday } from "@/entities/calendar";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";
import { plural } from "@/shared/lib/plural";

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  void qc.invalidateQueries({ queryKey: ["holidays"] });
  void qc.invalidateQueries({ queryKey: ["calendar"] });
};

/** Form tambah hari libur (Tech Lead/Superadmin). Penugasan yang kena hanya diberi peringatan. */
export function AddHolidayForm() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => createHoliday({ date, name: name.trim() }),
    onSuccess: (h) => {
      invalidate(queryClient);
      setDate("");
      setName("");
      notify.success(
        "Holiday added",
        h.conflicts.length > 0 ? { description: `This date has ${plural(h.conflicts.length, "assignment")}. Tell the project's PM.` } : undefined,
      );
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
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
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
        <Field label="Holiday date" error={error ?? undefined}>
          {(f) => <Input type="date" {...f} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label="Holiday name">
          {(f) => <Input {...f} value={name} maxLength={255} placeholder="Example: Office closure" onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Button type="submit" variant="solid" leadingIcon={<Plus />} loading={add.isPending}>
          Add holiday
        </Button>
      </div>
    </form>
  );
}

export function DeleteHolidayButton({ holiday }: { holiday: Holiday }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteHoliday(holiday.holiday_id),
    onSuccess: () => {
      invalidate(queryClient);
      notify.success("Holiday removed");
    },
    onError: (e) => notify.info("The holiday could not be removed", { description: e.message }),
  });
  return (
    <Button
      type="button"
      variant="quiet"
      size="sm"
      leadingIcon={<Trash2 />}
      loading={remove.isPending}
      aria-label={`Remove ${holiday.name}`}
      onClick={() => remove.mutate()}
    >
      Remove
    </Button>
  );
}
