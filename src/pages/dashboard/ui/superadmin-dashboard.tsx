/**
 * Dashboard Superadmin: ringkasan akun dan role. Superadmin hanya mengurus user dan hak akses
 * (keputusan 10 Des 2026), jadi tidak ada data proyek, temuan, atau katalog di sini.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Lock, Users, UsersRound } from "lucide-react";
import { Link } from "react-router";
import { listRoles, listUsers, RoleBadge, roleNamesOf } from "@/entities/user";
import { BentoCard } from "@/shared/ui/bento-grid";
import { Button } from "@/shared/ui/button";
import { SummaryTile } from "@/shared/ui/summary-tile";
import { roleComposition } from "../model/superadmin-metrics";
import { CardEmpty, CardError, CardSkeleton } from "./superadmin/card-states";

export function SuperAdminDashboard() {
  const users = useQuery({ queryKey: ["users", "all"], queryFn: () => listUsers() });
  const roles = useQuery({ queryKey: ["roles"], queryFn: listRoles });
  const people = users.data ?? [];
  const rows = roleComposition(people, (roles.data ?? []).map((r) => r.role_name));
  const max = Math.max(1, ...rows.map((r) => r.count));
  const error = users.error ?? roles.error;

  return (
    <div className="flex flex-col gap-5" data-slot="superadmin-dashboard">
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Account Summary">
        <SummaryTile
          label="Users"
          value={users.data ? people.length : null}
          unit="Accounts"
          icon={<Users />}
          fill="brand"
          loading={users.isLoading}
        />
        <SummaryTile
          label="Roles"
          value={roles.data ? roles.data.length : null}
          unit="Roles"
          icon={<Lock />}
          loading={roles.isLoading}
        />
        <SummaryTile
          label="With 2+ Roles"
          value={users.data ? people.filter((u) => roleNamesOf(u).length > 1).length : null}
          unit="People"
          icon={<UsersRound />}
          loading={users.isLoading}
        />
      </section>

      <BentoCard
        role="region"
        aria-label="Users by role"
        title="Users by role"
        description="Someone with two roles is counted in both."
        icon={<UsersRound />}
        action={
          <Button asChild variant="link" trailingIcon={<ArrowRight />} className="h-auto p-0 text-xs">
            <Link to="/users">Manage users</Link>
          </Button>
        }
      >
        {error ? (
          <CardError title="Could not load users" error={error} />
        ) : users.isLoading || roles.isLoading ? (
          <CardSkeleton rows={5} />
        ) : rows.length === 0 ? (
          <CardEmpty>No users yet.</CardEmpty>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((r) => (
              <li key={r.role} className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between gap-2">
                  <RoleBadge role={r.role} />
                  <span className="text-body-sm text-ink tabular-nums">{r.count}</span>
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-surface-subtle" aria-hidden>
                  <span className="block h-full rounded-full bg-ink-muted" style={{ width: `${(r.count / max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </BentoCard>
    </div>
  );
}
