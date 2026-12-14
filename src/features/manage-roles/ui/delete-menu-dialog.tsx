import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteMenu } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { notify } from "@/shared/ui/toast";

type Props = {
  menu: { key: string; name: string } | undefined;
  onClose: () => void;
  onDeleted: (menuKey: string) => void;
};

/** Konfirmasi hapus menu tambahan; menu bawaan tidak pernah sampai ke sini. */
export function DeleteMenuDialog({ menu, ...rest }: Props) {
  return (
    <Dialog open={menu !== undefined} onOpenChange={(next) => !next && rest.onClose()}>
      <DialogContent size="sm">{menu ? <Confirm key={menu.key} menu={menu} {...rest} /> : null}</DialogContent>
    </Dialog>
  );
}

function Confirm({ menu, onClose, onDeleted }: Props & { menu: NonNullable<Props["menu"]> }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteMenu(menu.key),
    onSuccess: () => {
      onDeleted(menu.key);
      onClose();
      for (const key of ["roles", "menus", "permission-routes", "session"]) void queryClient.invalidateQueries({ queryKey: [key] });
      notify.success("Menu deleted");
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Delete {menu.name}?</DialogTitle>
        <DialogDescription>
          Its checkboxes are removed for every role. Its routes stay on the server, but are refused until another menu takes them.
        </DialogDescription>
      </DialogHeader>
      {remove.error ? (
        <Alert tone="error" title="Could not delete the menu" compact>
          {remove.error.message}
        </Alert>
      ) : null}
      <DialogFooter>
        <Button variant="quiet" disabled={remove.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="solid" loading={remove.isPending} onClick={() => remove.mutate()}>
          Yes, delete menu
        </Button>
      </DialogFooter>
    </div>
  );
}
