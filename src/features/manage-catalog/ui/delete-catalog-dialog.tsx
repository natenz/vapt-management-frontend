import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteCatalog, type CatalogVulna } from "@/entities/catalog";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { notify } from "@/shared/ui/toast";

/** Konfirmasi hapus entri katalog. Temuan yang memakainya menyimpan salinan teksnya sendiri. */
export function DeleteCatalogDialog({ entry, onClose }: { entry: CatalogVulna; onClose: () => void }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteCatalog(entry.vulna_id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["findings"] });
      notify.success("Catalog entry deleted");
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(next) => !next && !remove.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete catalog entry</DialogTitle>
          <DialogDescription>
            {`"${entry.title}" will be removed from the catalog. This cannot be undone.`}
          </DialogDescription>
        </DialogHeader>
        {remove.error ? (
          <Alert tone="error" title="Could not delete the entry" compact>
            {remove.error.message}
          </Alert>
        ) : null}
        <p className="mt-2 text-body-sm text-ink-secondary">
          Findings that already use it keep their own text and severity, but are no longer linked to a catalog entry.
        </p>
        <DialogFooter>
          <Button type="button" variant="quiet" disabled={remove.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="solid" loading={remove.isPending} onClick={() => remove.mutate()}>
            Yes, delete entry
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
