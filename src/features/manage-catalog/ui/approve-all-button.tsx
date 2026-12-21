import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { reviewCatalog, type CatalogVulna } from "@/entities/catalog";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { notify } from "@/shared/ui/toast";

/** "Approve all" untuk usulan yang sedang tampil, selalu dengan konfirmasi. */
export function ApproveAllButton({ entries }: { entries: CatalogVulna[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const approve = useMutation({
    mutationFn: async (rows: CatalogVulna[]) => {
      let done = 0;
      // Satu per satu: berhenti di kegagalan pertama, dan yang sudah disetujui tetap disetujui.
      for (const row of rows) {
        try {
          await reviewCatalog(row.vulna_id, "approved");
        } catch (error) {
          throw new Error(`${done} of ${rows.length} approved, then it failed: ${(error as Error).message}`);
        }
        done++;
      }
      return done;
    },
    onSuccess: (done) => {
      setOpen(false);
      notify.success(`${plural(done, "submission")} approved`);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["catalog"] }),
  });
  if (entries.length === 0 && !open) return null;
  return (
    <>
      <Button
        type="button"
        variant="solid"
        leadingIcon={<CheckCheck />}
        onClick={() => {
          approve.reset();
          setOpen(true);
        }}
      >
        {`Approve all (${entries.length})`}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !approve.isPending && setOpen(next)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Approve all submissions?</DialogTitle>
            <DialogDescription>{`${plural(entries.length, "submission")} will be added to the catalog.`}</DialogDescription>
          </DialogHeader>
          {approve.error ? (
            <div className="mt-4">
              <Alert tone="error" title="Not everything was approved" compact>
                {approve.error.message}
              </Alert>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="quiet" disabled={approve.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="solid" loading={approve.isPending} disabled={entries.length === 0} onClick={() => approve.mutate(entries)}>
              Approve all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
