import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { setUserRoles, type User } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { notify } from "@/shared/ui/toast";
import { RolePicker, type RoleChoice } from "./role-picker";

/** Panel samping: role seseorang, role defaultnya, dan apa yang bisa dilakukan sebagai tiap role. */
export function UserRolesSheet({ user, onClose }: { user: User; onClose: () => void }) {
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
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader className="px-5 py-5 sm:px-8">
          <SheetTitle className="break-words">{user.profile?.full_name ?? user.username}</SheetTitle>
          <SheetDescription className="break-all">{user.email}</SheetDescription>
        </SheetHeader>

        <SheetBody className="flex flex-col gap-6 px-5 sm:px-8">
          {save.error ? (
            <Alert tone="error" title="Could not save roles">
              {save.error.message}
            </Alert>
          ) : null}
          <RolePicker value={choice} onChange={setChoice} />
        </SheetBody>

        <SheetFooter className="px-5 sm:px-8">
          <SheetClose asChild>
            <Button variant="quiet">Cancel</Button>
          </SheetClose>
          <Button variant="solid" loading={save.isPending} onClick={() => save.mutate()}>
            Save changes
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
