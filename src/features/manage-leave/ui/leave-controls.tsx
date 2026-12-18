import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createLeave, deleteLeave, type Leave } from "@/entities/calendar";
import { listUsers, roleNamesOf } from "@/entities/user";
import { fmtDate } from "@/shared/lib/format";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";

const select = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring";

/** Yang bekerja di proyek: cuti hanya untuk mereka, bukan untuk Tech Lead atau Super Admin. */
const TEAM_ROLES = ["pentester", "project_manager", "technical_writer"];

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  void qc.invalidateQueries({ queryKey: ["leaves"] });
  void qc.invalidateQueries({ queryKey: ["calendar"] });
};

/**
 * Tombol "Add leave" dan popup-nya. Siapa saja mencatat cutinya sendiri; yang berhak mengelola cuti semua orang
 * (`canPickPerson`, Tech Lead) memilih orangnya. Penugasan yang kena hanya diberi peringatan.
 */
export function AddLeaveButton({ canPickPerson }: { canPickPerson: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const users = useQuery({ queryKey: ["users", "all"], queryFn: () => listUsers(), enabled: canPickPerson && open });
  const people = (users.data ?? []).filter((u) => roleNamesOf(u).some((r) => TEAM_ROLES.includes(r)));

  const add = useMutation({
    mutationFn: () =>
      createLeave({
        ...(canPickPerson ? { sys_user_id: Number(person) } : {}),
        start_date: from,
        end_date: to,
        reason: reason.trim(),
      }),
    onSuccess: (leave) => {
      invalidate(queryClient);
      setOpen(false);
      notify.success(
        "Leave added",
        leave.conflicts.length > 0
          ? { description: `${leave.name} has ${plural(leave.conflicts.length, "assignment")} on these days. Tell the project's PM.` }
          : undefined,
      );
    },
  });

  const start = () => {
    setPerson("");
    setFrom("");
    setTo("");
    setReason("");
    setError(null);
    add.reset();
    setOpen(true);
  };

  return (
    <>
      <Button type="button" variant="solid" leadingIcon={<Plus />} onClick={start}>
        Add leave
      </Button>
      <Dialog open={open} onOpenChange={(next) => !add.isPending && setOpen(next)}>
        <DialogContent size="sm" persistent>
          <DialogHeader>
            <DialogTitle>Add leave</DialogTitle>
            <DialogDescription>
              {canPickPerson ? "Record when a resource is away." : "Record when you are away."} Weekends and holidays are not counted.
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canPickPerson && !person) return setError("Choose who is on leave");
              if (!from || !to) return setError("Enter the first and last day of the leave");
              if (to < from) return setError("The last day must be on or after the first day");
              setError(null);
              add.mutate();
            }}
          >
            {add.error ? (
              <Alert tone="error" title="Could not add the leave" compact>
                {add.error.message}
              </Alert>
            ) : null}
            {error ? (
              <Alert tone="error" title="Check the form" compact>
                {error}
              </Alert>
            ) : null}
            {canPickPerson ? (
              <Field label="Resource">
                {(f) => (
                  <select {...f} className={select} value={person} onChange={(e) => setPerson(e.target.value)}>
                    <option value="">{users.isLoading ? "Loading..." : "Choose a person"}</option>
                    {people.map((u) => (
                      <option key={u.sys_user_id} value={u.sys_user_id}>
                        {u.profile?.full_name?.trim() || u.username}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">{(f) => <Input type="date" {...f} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
              <Field label="To">{(f) => <Input type="date" {...f} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
            </div>
            <Field label="Reason (optional)">
              {(f) => <Input {...f} value={reason} maxLength={255} placeholder="Example: Annual leave" onChange={(e) => setReason(e.target.value)} />}
            </Field>
            <DialogFooter className="mt-4">
              <Button type="button" variant="quiet" disabled={add.isPending} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="solid" loading={add.isPending}>
                Add leave
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DeleteLeaveButton({ leave }: { leave: Leave }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteLeave(leave.leave_id),
    onSuccess: () => {
      invalidate(queryClient);
      setOpen(false);
      notify.success("Leave removed");
    },
  });
  return (
    <>
      <Button
        type="button"
        variant="quiet"
        size="sm"
        leadingIcon={<Trash2 />}
        aria-label={`Remove leave of ${leave.name}, ${fmtDate(leave.start_date)}`}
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
            <DialogTitle>Remove leave?</DialogTitle>
            <DialogDescription>
              {leave.name}, {fmtDate(leave.start_date)} – {fmtDate(leave.end_date)}. Those days count as working days again.
            </DialogDescription>
          </DialogHeader>
          {remove.error ? (
            <div className="mt-4">
              <Alert tone="error" title="The leave could not be removed" compact>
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
