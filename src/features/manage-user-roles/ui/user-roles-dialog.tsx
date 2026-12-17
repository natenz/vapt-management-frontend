import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { setUserRoles, type User } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { notify } from "@/shared/ui/toast";
import { RolePicker, type RoleChoice } from "./role-picker";

/** Popup: role seseorang, role defaultnya, dan apa yang bisa dilakukan sebagai tiap role. */
export function UserRolesDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<RoleChoice>(() => ({
    selected: user.roles?.map((r) => r.role_id) ?? [user.role_id],
    defaultId: user.default_role_id ?? user.role_id,
  }));

  const save = useMutation({
    mutationFn: () => setUserRoles(user.sys_user_id, { role_ids: choice.selected, default_role_id: choice.defaultId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
      notify.success("Roles updated");
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent size="lg" persistent className="flex max-h-[90dvh] flex-col p-5 sm:p-8">
        <DialogHeader>
          <DialogTitle className="break-words">{user.profile?.full_name ?? user.username}</DialogTitle>
          <DialogDescription className="break-all">{user.email}</DialogDescription>
        </DialogHeader>

        <div className="mt-6 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pr-1">
          {save.error ? (
            <Alert tone="error" title="Could not save roles">
              {save.error.message}
            </Alert>
          ) : null}
          <RolePicker value={choice} onChange={setChoice} />
        </div>

        <DialogFooter className="mt-6">
          <Button variant="quiet" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" loading={save.isPending} onClick={() => save.mutate()}>
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
