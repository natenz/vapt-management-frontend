import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Lock, MoreHorizontal } from "lucide-react";
import { Fragment, useState } from "react";
import {
  getRolePermissions,
  listMenus,
  listPermissionRoutes,
  setRolePermissions,
  type RoleDetail,
  type RolePermissionInput,
} from "@/entities/user";
import type { RoleMenuPermission } from "@/shared/api/schemas";
import { useAccess } from "@/entities/session";
import { roleLabel } from "@/shared/config/roles";
import { cn } from "@/shared/lib/cn";
import type { PermissionAction } from "@/shared/lib/permissions";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { SearchInput } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";
import { ACTION_HINTS, ACTIONS, isBlocked, isLocked, MENU_GROUPS } from "../model/matrix-rules";
import { menuHasAction } from "../model/menu-actions";
import { DeleteMenuDialog } from "./delete-menu-dialog";
import { RoleFormDialog } from "./role-form-dialog";
import { RoleInfoDialog } from "./role-info-dialog";
import { RouteChip } from "./route-chip";

const SCOPE_SHORT: Record<string, string> = { all: "All projects", own_pm: "Own projects", assigned: "Assigned only" };
const NO_RIGHTS = { can_read: false, can_create: false, can_update: false, can_delete: false, can_approve: false, can_print: false };

type Menu = { key: string; name: string };

const toInput = (p: RoleMenuPermission): RolePermissionInput => ({
  menu_key: p.menu_key,
  can_read: p.can_read,
  can_create: p.can_create,
  can_update: p.can_update,
  can_delete: p.can_delete,
  can_approve: p.can_approve,
  can_print: p.can_print,
});
const editKey = (roleId: number, menuKey: string) => `${roleId}|${menuKey}`;
const differs = (a: RolePermissionInput, b: RolePermissionInput) => ACTIONS.filter(({ key }) => a[key] !== b[key]).length;

/**
 * Hak semua role dalam satu tabel: baris = menu, bisa dibuka jadi satu baris per aksi beserta route API-nya;
 * kolom = role. Perubahan dikumpulkan dulu lalu disimpan sekaligus.
 */
export function PermissionMatrix({ roles }: { roles: RoleDetail[] }) {
  const queryClient = useQueryClient();
  const results = useQueries({
    queries: roles.map((r) => ({ queryKey: ["roles", r.role_id, "permissions"], queryFn: () => getRolePermissions(r.role_id) })),
  });
  const routes = useQuery({ queryKey: ["permission-routes"], queryFn: listPermissionRoutes });
  const menuList = useQuery({ queryKey: ["menus"], queryFn: listMenus });
  const canDeleteMenu = useAccess().can("roles", "can_delete");
  const [deleting, setDeleting] = useState<Menu>();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  // Yang sudah diubah di layar tapi belum disimpan: "role|menu" -> hak lengkap.
  const [edits, setEdits] = useState<Record<string, RolePermissionInput>>({});
  const [info, setInfo] = useState<{ roleId: number; open: boolean }>({ roleId: 0, open: false });
  const [editing, setEditing] = useState<{ role?: RoleDetail; open: boolean }>({ open: false });

  const saved = new Map<string, RoleMenuPermission>();
  const menus: Menu[] = [];
  roles.forEach((role, i) => {
    for (const row of results[i]?.data ?? []) {
      saved.set(editKey(role.role_id, row.menu_key), row);
      if (!menus.some((m) => m.key === row.menu_key)) menus.push({ key: row.menu_key, name: row.menu_name });
    }
  });

  const serverRow = (roleId: number, menuKey: string): RolePermissionInput => {
    const row = saved.get(editKey(roleId, menuKey));
    return row ? toInput(row) : { menu_key: menuKey, ...NO_RIGHTS };
  };
  const valueOf = (roleId: number, menuKey: string) => edits[editKey(roleId, menuKey)] ?? serverRow(roleId, menuKey);
  const changeCount = Object.entries(edits).reduce((n, [key, edit]) => n + differs(edit, serverRow(Number(key.split("|")[0]), edit.menu_key)), 0);

  const toggle = (roleId: number, menuKey: string, action: PermissionAction) => {
    const base = valueOf(roleId, menuKey);
    const next = { ...base, [action]: !base[action] };
    setEdits((current) => {
      const copy = { ...current };
      if (differs(next, serverRow(roleId, menuKey)) === 0) delete copy[editKey(roleId, menuKey)];
      else copy[editKey(roleId, menuKey)] = next;
      return copy;
    });
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["roles"] });
    // Hak akun yang sedang masuk ikut berubah kalau role-nya yang diedit.
    void queryClient.invalidateQueries({ queryKey: ["session"] });
  };
  const save = useMutation({
    mutationFn: async () => {
      const byRole = new Map<number, RolePermissionInput[]>();
      for (const [key, edit] of Object.entries(edits)) {
        const roleId = Number(key.split("|")[0]);
        byRole.set(roleId, [...(byRole.get(roleId) ?? []), edit]);
      }
      for (const [roleId, rows] of byRole) await setRolePermissions(roleId, rows);
    },
    onSuccess: () => {
      setEdits({});
      refresh();
      notify.success("Permissions saved");
    },
    // Sebagian role bisa sudah tersimpan sebelum gagal: muat ulang supaya yang tersimpan tidak dihitung lagi.
    onError: refresh,
  });

  // Menu tambahan Super Admin: hanya aksi yang punya route (plus read kalau punya halaman) yang berpengaruh.
  const added = new Map((menuList.data ?? []).filter((m) => !m.built_in).map((m) => [m.menu_key, m]));
  const offered = (menuKey: string) => {
    const item = added.get(menuKey);
    if (!item) return ACTIONS.filter(({ key }) => menuHasAction(menuKey, key));
    return ACTIONS.filter(({ word }) => item.routes.some((r) => r.action === word) || (word === "read" && item.menu_url));
  };
  const untouched = (menuKey: string) => roles.every((r) => ACTIONS.every(({ key }) => !serverRow(r.role_id, menuKey)[key]));
  const hintOf = (menuKey: string, word: string) =>
    ACTION_HINTS[`${menuKey}.${word}`] ?? (word === "read" && added.get(menuKey)?.menu_url ? "Show it in the sidebar" : undefined);
  const forget = (menuKey: string) =>
    setEdits((current) => Object.fromEntries(Object.entries(current).filter(([, edit]) => edit.menu_key !== menuKey)));

  const q = search.trim().toLowerCase();
  const routesOf = (menuKey: string, word?: string) =>
    (routes.data ?? []).filter((r) => r.menu_key === menuKey && (!word || r.action === word));
  const visibleActions = (menu: Menu) => {
    const actions = offered(menu.key);
    if (!q || menu.name.toLowerCase().includes(q)) return actions;
    return actions.filter(({ word }) => routesOf(menu.key, word).some((r) => `${r.method} ${r.path}`.toLowerCase().includes(q)));
  };
  const known = new Set(MENU_GROUPS.flatMap((g) => g.keys));
  const groups = [
    ...MENU_GROUPS.map((g) => ({ label: g.label, menus: g.keys.flatMap((k) => menus.filter((m) => m.key === k)) })),
    { label: "Added menus", menus: menus.filter((m) => added.has(m.key)) },
    { label: "Other", menus: menus.filter((m) => !known.has(m.key) && !added.has(m.key)) },
  ]
    .map((g) => ({ label: g.label, items: g.menus.map((menu) => ({ menu, actions: visibleActions(menu) })).filter((x) => x.actions.length > 0) }))
    .filter((g) => g.items.length > 0);

  const loading = results.some((r) => r.isLoading) || routes.isLoading || menuList.isLoading;
  const loadError = results.find((r) => r.error)?.error ?? routes.error ?? menuList.error;
  const headCell = "border-b border-border bg-surface py-2 align-bottom font-normal lg:sticky lg:-top-8 lg:z-10";
  // Di HP tabelnya digeser ke samping; kolom menu ditahan di kiri supaya tetap tahu baris mana yang dicentang.
  const menuCell = "sticky left-0 z-[1] bg-surface text-left font-normal max-sm:border-r max-sm:border-border";

  return (
    <div className="flex flex-col gap-3">
      <div className="sm:max-w-xs">
        <SearchInput aria-label="Search menu or route" placeholder="Search menu or route" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {loadError ? (
        <Alert tone="error" title="Could not load permissions" compact>
          {loadError.message}
        </Alert>
      ) : null}
      {save.error ? (
        <Alert tone="error" title="Could not save permissions" compact>
          {save.error.message}
        </Alert>
      ) : null}

      {loading ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface lg:overflow-visible">
          <table className="w-full min-w-[34rem] border-collapse text-body-sm sm:min-w-[46rem]">
            <caption className="sr-only">What each role can do on each menu</caption>
            <thead>
              <tr>
                <th scope="col" className={cn(headCell, "sticky left-0 z-20 w-52 rounded-tl-md px-4 text-left text-caption text-ink-muted sm:w-[42%]")}>
                  Menu, action, and API routes
                </th>
                {roles.map((role) => (
                  <th key={role.role_id} scope="col" className={cn(headCell, "min-w-16 px-1 text-center last:rounded-tr-md")}>
                    <button
                      type="button"
                      aria-label={`${roleLabel(role.role_name)} details`}
                      onClick={() => setInfo({ roleId: role.role_id, open: true })}
                      className="mx-auto flex rounded-xs px-1 text-ink-muted hover:bg-surface-subtle hover:text-ink focus-ring"
                    >
                      <MoreHorizontal className="size-4" aria-hidden />
                    </button>
                    <span className="block text-body-sm text-ink">{roleLabel(role.role_name)}</span>
                    <span className="block text-caption text-ink-muted">{SCOPE_SHORT[role.data_scope ?? "assigned"]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <Fragment key={group.label}>
                  <tr className="bg-surface-subtle">
                    <th scope="colgroup" colSpan={roles.length + 1} className="border-t border-border px-4 py-1 text-left text-caption font-normal text-ink-muted">
                      <span className="sticky left-4">{group.label}</span>
                    </th>
                  </tr>
                  {group.items.map(({ menu, actions }) => {
                    const isOpen = q ? true : Boolean(open[menu.key]);
                    const routeCount = new Set(routesOf(menu.key).map((r) => `${r.method} ${r.path}`)).size;
                    const Chevron = isOpen ? ChevronDown : ChevronRight;
                    return (
                      <Fragment key={menu.key}>
                        <tr className="border-t border-border">
                          <th scope="row" className={cn(menuCell, "px-4 py-2")}>
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                onClick={() => setOpen((current) => ({ ...current, [menu.key]: !current[menu.key] }))}
                                className="flex items-center gap-2 rounded-xs text-left focus-ring"
                              >
                                <Chevron className="size-4 shrink-0 text-ink-muted" aria-hidden />
                                <span className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="text-title-sm font-normal text-ink">{menu.name}</span>
                                  <span className="text-caption text-ink-muted">{routeCount ? plural(routeCount, "route") : "page only"}</span>
                                </span>
                              </button>
                              {added.has(menu.key) && untouched(menu.key) ? (
                                <span className="rounded-xs bg-brand-soft px-1.5 text-caption text-ink">New</span>
                              ) : null}
                              {added.has(menu.key) && canDeleteMenu ? (
                                <button
                                  type="button"
                                  aria-label={`Delete menu ${menu.name}`}
                                  onClick={() => setDeleting(menu)}
                                  className="rounded-xs text-caption text-ink-muted underline hover:text-error focus-ring"
                                >
                                  Delete
                                </button>
                              ) : null}
                            </span>
                          </th>
                          {roles.map((role) => (
                            <td key={role.role_id} className="px-1 py-2 text-center">
                              {isOpen ? null : (
                                <Summary role={role} menuKey={menu.key} offered={offered(menu.key)} value={valueOf(role.role_id, menu.key)} />
                              )}
                            </td>
                          ))}
                        </tr>
                        {isOpen
                          ? actions.map((action) => (
                              <tr key={action.key} className="border-t border-border">
                                <th scope="row" className={cn(menuCell, "py-2 pr-3 pl-8 sm:pl-10")}>
                                  <span className="flex flex-wrap items-baseline gap-x-3">
                                    <span className="text-ink capitalize">{action.word}</span>
                                    <span className="text-caption text-ink-muted">{hintOf(menu.key, action.word)}</span>
                                  </span>
                                  <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
                                    {routesOf(menu.key, action.word).map((r) => (
                                      <RouteChip key={`${r.method} ${r.path}`} route={r} />
                                    ))}
                                  </span>
                                </th>
                                {roles.map((role) => {
                                  const blocked = isBlocked(role, menu.key);
                                  const locked = isLocked(role, menu.key, action.key);
                                  return (
                                    <td key={role.role_id} className="px-1 py-2">
                                      {/* Gembok ditaruh di luar alur supaya kotaknya tetap sejajar di tengah kolom. */}
                                      <span className="relative mx-auto flex size-4">
                                        <Checkbox
                                          aria-label={`${menu.name} ${action.word} for ${roleLabel(role.role_name)}`}
                                          checked={!blocked && valueOf(role.role_id, menu.key)[action.key]}
                                          disabled={blocked || locked}
                                          title={
                                            blocked
                                              ? `Not available for ${roleLabel(role.role_name)}`
                                              : locked
                                                ? "Always on for Super Admin, so someone can always manage access"
                                                : undefined
                                          }
                                          className={blocked ? "disabled:border-border disabled:bg-border" : undefined}
                                          onCheckedChange={() => toggle(role.role_id, menu.key, action.key)}
                                        />
                                        {locked ? <Lock className="absolute top-0.5 left-full ml-1 size-3 text-ink-muted" aria-hidden /> : null}
                                      </span>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))
                          : null}
                      </Fragment>
                    );
                  })}
                </Fragment>
              ))}
              {groups.length === 0 ? (
                <tr>
                  <td colSpan={roles.length + 1} className="px-4 py-6 text-center text-body-sm text-ink-muted">
                    No menu or route matches your search.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-caption text-ink-muted">
        R Read, C Create, U Update, D Delete, A Approve, P Print. A grey box is not available for that role; a lock is always on.
      </p>

      {changeCount > 0 ? (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-sm bg-warning-bg px-3 py-2 text-body-sm text-ink">
          <span>
            {changeCount} unsaved {changeCount === 1 ? "change" : "changes"}
          </span>
          <span className="flex gap-2">
            <Button variant="quiet" disabled={save.isPending} onClick={() => setEdits({})}>
              Discard
            </Button>
            <Button variant="solid" loading={save.isPending} onClick={() => save.mutate()}>
              Save changes
            </Button>
          </span>
        </div>
      ) : null}

      <RoleInfoDialog
        role={roles.find((r) => r.role_id === info.roleId)}
        open={info.open}
        onClose={() => setInfo((current) => ({ ...current, open: false }))}
        onEdit={(role) => {
          setInfo((current) => ({ ...current, open: false }));
          setEditing({ role, open: true });
        }}
      />
      <RoleFormDialog role={editing.role} open={editing.open} onOpenChange={(next) => setEditing((current) => ({ ...current, open: next }))} />
      <DeleteMenuDialog menu={deleting} onClose={() => setDeleting(undefined)} onDeleted={forget} />
    </div>
  );
}

/** Ringkasan saat menu tertutup: huruf hak yang dimiliki role itu. */
function Summary({ role, menuKey, offered, value }: { role: RoleDetail; menuKey: string; offered: typeof ACTIONS; value: RolePermissionInput }) {
  if (isBlocked(role, menuKey)) {
    return <span className="mx-auto flex size-4 rounded-xs bg-border" title={`Not available for ${roleLabel(role.role_name)}`} />;
  }
  const held = offered.filter(({ key }) => value[key]);
  if (held.length === 0) return <span className="text-ink-muted">–</span>;
  return (
    <span className="inline-flex flex-wrap justify-center gap-0.5" title={held.map((a) => a.word).join(", ")}>
      {held.map((a) => (
        <span key={a.key} className="flex size-4 items-center justify-center rounded-xs bg-brand-soft text-caption text-ink">
          {a.letter}
        </span>
      ))}
    </span>
  );
}

