import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createMenu, listServerRoutes, type ServerRoute } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";
import { ACTIONS } from "../model/matrix-rules";
import { RouteChip } from "./route-chip";

/** Tebakan awal aksi sebuah route dari method-nya; Super Admin bisa menggantinya. */
const METHOD_ACTION: Record<string, string> = { GET: "read", POST: "create", PUT: "update", PATCH: "update", DELETE: "delete" };
const nameOf = (route: ServerRoute) => `${route.method} ${route.path}`;

export function MenuFormDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {/* Dipasang tiap kali dibuka, jadi server selalu dicek ulang dan isian lama tidak terbawa. */}
        <MenuForm onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  );
}

function MenuForm({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const routes = useQuery({ queryKey: ["server-routes"], queryFn: listServerRoutes, gcTime: 0 });
  const [name, setName] = useState("");
  const [page, setPage] = useState("");
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<Record<string, string>>({});

  const found = routes.data ?? [];
  const actionOf = (route: ServerRoute) => chosen[nameOf(route)] ?? METHOD_ACTION[route.method] ?? "read";
  const picked = found.filter((r) => !skipped[nameOf(r)]);
  const ready = name.trim() !== "" && picked.length > 0;

  const save = useMutation({
    mutationFn: () =>
      createMenu({
        name: name.trim(),
        ...(page.trim() ? { url: page.trim() } : {}),
        routes: picked.map((r) => ({ method: r.method, path: r.path, action: actionOf(r) })),
      }),
    onSuccess: () => {
      for (const key of ["roles", "menus", "permission-routes"]) void queryClient.invalidateQueries({ queryKey: [key] });
      notify.success("Menu added");
      onOpenChange(false);
    },
    // Ditolak bisa karena route-nya sudah diambil menu lain: muat ulang daftarnya.
    onError: () => void queryClient.invalidateQueries({ queryKey: ["server-routes"] }),
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) save.mutate();
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>Add menu</DialogTitle>
        <DialogDescription>A menu can only be added for a feature the server already has.</DialogDescription>
      </DialogHeader>

      {routes.error ? (
        <Alert tone="error" title="Could not check the server" compact>
          {routes.error.message}
        </Alert>
      ) : null}
      {save.error ? (
        <Alert tone="error" title="Could not add the menu" compact>
          {save.error.message}
        </Alert>
      ) : null}

      {routes.isLoading ? <Skeleton className="h-32" /> : null}
      {routes.data && found.length === 0 ? (
        <div className="rounded-sm border border-dashed border-border p-4 text-center">
          <p className="text-body-sm text-ink">The server has no new feature yet</p>
          <p className="text-caption text-ink-muted">A developer builds it first. Its routes then show up here.</p>
        </div>
      ) : null}
      {found.length > 0 ? (
        <FieldGroup>
          <Field label="Menu name">
            {(f) => <Input autoFocus placeholder="Audit Log" {...f} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-label text-ink">Routes found on the server</legend>
            <ul className="divide-y divide-border rounded-sm border border-border">
              {found.map((route) => (
                <li key={nameOf(route)} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <Checkbox
                    aria-label={nameOf(route)}
                    checked={!skipped[nameOf(route)]}
                    onCheckedChange={(next) => setSkipped((current) => ({ ...current, [nameOf(route)]: next !== true }))}
                  />
                  <RouteChip route={route} />
                  <select
                    aria-label={`Action for ${nameOf(route)}`}
                    value={actionOf(route)}
                    onChange={(e) => setChosen((current) => ({ ...current, [nameOf(route)]: e.target.value }))}
                    className="ml-auto h-8 rounded-sm border border-border-control bg-surface px-2 text-body-sm text-ink capitalize focus-ring"
                  >
                    {ACTIONS.map(({ word }) => (
                      <option key={word} value={word}>
                        {word}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          </fieldset>
          <Field label="Page (optional)" helper="If the developer also built a web page, the menu shows in the sidebar for roles that may view it.">
            {(f) => <Input placeholder="/audit-log" {...f} value={page} onChange={(e) => setPage(e.target.value)} />}
          </Field>
        </FieldGroup>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="quiet" disabled={save.isPending} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" variant="solid" disabled={!ready || save.isPending} loading={save.isPending}>
          Add menu
        </Button>
      </DialogFooter>
    </form>
  );
}
