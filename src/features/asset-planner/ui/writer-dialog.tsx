import { useState } from "react";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

export type WriterChoice = { userId: number; name: string };

/** Popup "Assign Technical Writer". Dipasang hanya saat terbuka, jadi centangnya mulai dari data tersimpan. */
export function WriterDialog({ writers, initial, canUnassign, saving, saveError, onSave, onClose }: {
  writers: WriterChoice[];
  /** user_id yang sudah tersimpan. */
  initial: number[];
  canUnassign: boolean;
  saving: boolean;
  saveError: string | null;
  onSave: (selected: number[]) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent size="sm" persistent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assign Technical Writer</DialogTitle>
          <DialogDescription>Choose who writes the report for this project.</DialogDescription>
        </DialogHeader>
        {saveError ? (
          <div className="mt-4">
            <Alert tone="error" title="Could not save the Technical Writer" compact>{saveError}</Alert>
          </div>
        ) : null}
        {writers.length === 0 ? (
          <p className="mt-4 text-body-sm text-ink-muted">No Technical Writer data.</p>
        ) : (
          <ul className="mt-4 flex flex-col">
            {writers.map((w) => {
              const id = `writer-${w.userId}`;
              const checked = selected.includes(w.userId);
              return (
                <li key={w.userId} className="flex min-h-11 items-center gap-3 border-b border-border last:border-b-0">
                  <Checkbox
                    id={id}
                    checked={checked}
                    // Yang sudah tersimpan hanya bisa dilepas dengan haknya.
                    disabled={saving || (checked && !canUnassign && initial.includes(w.userId))}
                    onCheckedChange={() => setSelected(checked ? selected.filter((x) => x !== w.userId) : [...selected, w.userId])}
                  />
                  <label htmlFor={id} className="py-2 text-body-sm text-ink">{w.name}</label>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button type="button" variant="quiet" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="button" variant="solid" loading={saving} onClick={() => onSave(selected)}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
