import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useSession } from "@/entities/session";
import { updateUser, type User } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { notify } from "@/shared/ui/toast";

const schema = z.object({
  full_name: z.string().trim().min(1, "Full name is required").max(255, "Full name can be at most 255 characters"),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(100, "Username can be at most 100 characters")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may only contain letters, numbers, dots, hyphens, or underscores"),
  email: z.string().trim().min(1, "Email is required").email("Invalid email format").max(255, "Email can be at most 255 characters"),
  department: z.string().trim().max(100, "Department can be at most 100 characters").optional(),
  phone_number: z.string().trim().max(30, "Phone number can be at most 30 characters").optional(),
});
type FormValues = z.infer<typeof schema>;

const valuesOf = (user: User): FormValues => ({
  full_name: user.profile?.full_name ?? user.username,
  username: user.username,
  email: user.email,
  department: user.profile?.department ?? "",
  phone_number: user.profile?.phone_number ?? "",
});

/** Tombol "Edit profile" dan popup-nya. Hanya dipasang untuk yang punya hak ubah user. */
export function EditProfileDialog({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const setUser = useSession((s) => s.setUser);
  const [open, setOpen] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: valuesOf(user) });

  const save = useMutation({
    mutationFn: (values: FormValues) =>
      updateUser(user.sys_user_id, {
        full_name: values.full_name,
        username: values.username,
        email: values.email,
        department: values.department || undefined,
        phone_number: values.phone_number || undefined,
      }),
    onSuccess: (updated) => {
      setUser(updated);
      void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      setOpen(false);
      notify.success("Account information updated");
    },
  });

  const start = () => {
    reset(valuesOf(user));
    save.reset();
    setOpen(true);
  };

  return (
    <>
      <Button type="button" variant="solid" leadingIcon={<Pencil />} onClick={start}>
        Edit profile
      </Button>
      <Dialog open={open} onOpenChange={(next) => !save.isPending && setOpen(next)}>
        <DialogContent size="lg" persistent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>Your name, sign-in username, and contact details.</DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="mt-6 flex flex-col gap-4">
            {save.error ? (
              <Alert tone="error" title="Could not update the profile" compact>
                {save.error.message}
              </Alert>
            ) : null}
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full Name" error={errors.full_name?.message}>{(f) => <Input {...f} {...register("full_name")} />}</Field>
                <Field label="Username" error={errors.username?.message}>{(f) => <Input {...f} {...register("username")} />}</Field>
              </div>
              <Field label="Email" error={errors.email?.message}>{(f) => <Input type="email" {...f} {...register("email")} />}</Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Department / Division" error={errors.department?.message}>
                  {(f) => <Input placeholder="Offensive Security" {...f} {...register("department")} />}
                </Field>
                <Field label="Phone Number" error={errors.phone_number?.message}>
                  {(f) => <Input placeholder="081234567890" {...f} {...register("phone_number")} />}
                </Field>
              </div>
            </FieldGroup>
            <DialogFooter className="mt-4">
              <Button type="button" variant="quiet" disabled={save.isPending} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="solid" disabled={!isDirty} loading={save.isPending}>
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
