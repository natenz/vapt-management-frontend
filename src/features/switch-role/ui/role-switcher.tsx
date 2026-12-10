import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useNavigate } from "react-router";
import { useSession } from "@/entities/session";
import { roleLabel } from "@/shared/config/roles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { notify } from "@/shared/ui/toast";
import { switchRole } from "../api";

/**
 * Nama role di header. Bagi yang punya lebih dari satu role, namanya jadi tombol untuk berpindah; menu dan
 * halaman mengikuti role yang dipilih.
 */
export function RoleSwitcher() {
  const user = useSession((s) => s.user);
  const setSession = useSession((s) => s.setSession);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const roles = user?.roles ?? [];
  const activeId = user?.role?.role_id;
  const label = roleLabel(user?.role?.role_name);

  const change = useMutation({
    mutationFn: (roleId: number) => switchRole(roleId),
    onSuccess: (session) => {
      // Data yang sudah dimuat milik role lama.
      queryClient.clear();
      setSession(session);
      navigate("/dashboard");
      notify.success(`You are now working as ${roleLabel(session.user.role?.role_name)}`);
    },
    onError: (e) => notify.info("Could not switch role", { description: e.message }),
  });

  if (roles.length < 2) {
    return (
      <span className="hidden rounded-sm border border-border px-3 py-1 text-caption text-ink-secondary sm:inline-flex">
        {label}
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Role: ${label}. Switch role`}
        disabled={change.isPending}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm border border-border-control px-3 text-caption text-ink hover:bg-surface-subtle focus-ring disabled:text-ink-disabled"
      >
        {label}
        <ChevronDown className="size-3.5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel>Switch role</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={String(activeId)}
          onValueChange={(value) => Number(value) !== activeId && change.mutate(Number(value))}
        >
          {roles.map((r) => (
            <DropdownMenuRadioItem key={r.role_id} value={String(r.role_id)}>
              <span className="flex-1">{roleLabel(r.role_name)}</span>
              {r.role_id === user?.default_role_id ? <span className="text-caption text-ink-muted">Default</span> : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
