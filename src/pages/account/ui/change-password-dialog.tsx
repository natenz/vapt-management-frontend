import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { changePassword } from "@/features/auth";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";

const schema = z
  .object({
    old_password: z.string().min(1, "Current password is required"),
    new_password: z.string().min(8, "New password must be at least 8 characters").max(72, "New password can be at most 72 characters"),
    confirm_password: z.string().min(1, "Confirm the new password"),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "The new password confirmation does not match",
    path: ["confirm_password"],
  });
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = { old_password: "", new_password: "", confirm_password: "" };

/** Kotak password dengan tombol lihat/sembunyikan. Diisi lewat props `Field` dan `register`. */
function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className="pr-10" />
      <button
        type="button"
        aria-label={shown ? "Hide password" : "Show password"}
        onClick={() => setShown((v) => !v)}
        className="absolute top-1/2 right-3 -translate-y-1/2 rounded-sm p-1 text-ink-muted hover:text-ink focus-ring"
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** Tombol "Change password" dan popup-nya (semua role). */
export function ChangePasswordDialog() {
  const [open, setOpen] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const save = useMutation({
    mutationFn: (values: FormValues) => changePassword({ old_password: values.old_password, new_password: values.new_password }),
    onSuccess: () => {
      // Password tidak boleh tertinggal di memori form sesudah dipakai.
      reset(EMPTY);
      setOpen(false);
      notify.success("Password updated", { description: "Use your new password next time you sign in." });
    },
  });

  const change = (next: boolean) => {
    if (save.isPending) return;
    reset(EMPTY);
    save.reset();
    setOpen(next);
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => change(true)}>
        Change password
      </Button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent size="sm" persistent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>Verify your current password to set a new one.</DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="mt-6 flex flex-col gap-4">
            {save.error ? (
              <Alert tone="error" title="Could not update the password" compact>
                {save.error.message}
              </Alert>
            ) : null}
            <FieldGroup>
              <Field label="Current Password" error={errors.old_password?.message}>
                {(f) => <PasswordInput placeholder="Enter your current password" autoComplete="current-password" {...f} {...register("old_password")} />}
              </Field>
              <Field label="New Password" labelMeta={<span className="text-caption text-ink-muted">8 to 72 characters</span>} error={errors.new_password?.message}>
                {(f) => <PasswordInput placeholder="Enter the new password" autoComplete="new-password" {...f} {...register("new_password")} />}
              </Field>
              <Field label="Confirm New Password" error={errors.confirm_password?.message}>
                {(f) => <PasswordInput placeholder="Repeat the new password" autoComplete="new-password" {...f} {...register("confirm_password")} />}
              </Field>
            </FieldGroup>
            <DialogFooter className="mt-4">
              <Button type="button" variant="quiet" disabled={save.isPending} onClick={() => change(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="solid" loading={save.isPending}>
                Update Password
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
