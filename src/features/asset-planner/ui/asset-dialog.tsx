import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { assetTypeLabel } from "@/entities/project";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import {
  allocate,
  ASSET_TYPES,
  newKey,
  num,
  type DraftAsset,
  type DraftPentester,
} from "../model/asset-plan";
import { PentesterScheduleWarnings } from "./schedule-warnings";

const sel =
  "h-9 w-full rounded-sm border border-border-control bg-surface px-3 text-body-sm text-ink focus-ring";
const fmt = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : "-");

export interface PentesterPerson {
  sys_user_id: number;
  userId?: number;
  name: string;
}

export interface AssetDialogProps {
  /** Aset yang sedang diisi; null = modal tertutup. */
  initial: DraftAsset | null;
  isNew: boolean;
  canAssign: boolean;
  /** Ubah isi asset yang sudah tersimpan; asset baru selalu bisa diisi. */
  canEditAsset?: boolean;
  canReschedule?: boolean;
  canUnassign?: boolean;
  people: readonly PentesterPerson[];
  defaultRange: { start: string; end: string };
  /** Proyek pemilik asset; diisi supaya dialog bisa menampilkan peringatan bentrok jadwal dari BE. */
  projectId?: number;
  /** Kembalikan daftar error untuk draf ini; kosong = boleh diterapkan. */
  check: (draft: DraftAsset) => string[];
  /** Draf yang sudah lolos `check`; pemanggil yang menyimpannya ke server. */
  onSave: (draft: DraftAsset) => void;
  onClose: () => void;
  saving?: boolean;
  saveError?: string | null;
  /** Asset ini berubah di server sesudah popup dibuka: menyimpan akan menimpa perubahan itu. */
  stale?: boolean;
}

/** Popup isian satu aset beserta pentester-nya. "Save asset" langsung menyimpan ke server. */
export function AssetDialog({
  initial,
  isNew,
  canAssign,
  canEditAsset = true,
  canReschedule = true,
  canUnassign = true,
  people,
  defaultRange,
  projectId,
  check,
  onSave,
  onClose,
  saving = false,
  saveError = null,
  stale = false,
}: AssetDialogProps) {
  const [a, setA] = useState<DraftAsset | null>(initial);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setA(initial);
    setErrors([]);
  }, [initial]);

  if (!a) return <Dialog open={false} />;

  const patch = (p: Partial<DraftAsset>) => setA((x) => (x ? { ...x, ...p } : x));
  const patchAttribute = (key: string, value: string) =>
    patch({ attributes: { ...a.attributes, [key]: value } });
  const attribute = (key: string) =>
    typeof a.attributes?.[key] === "string" ? (a.attributes[key] as string) : "";
  const patchRow = (rk: string, p: Partial<DraftPentester>) =>
    patch({ pentesters: a.pentesters.map((r) => (r.key === rk ? { ...r, ...p } : r)) });

  const md = num(a.mandays);
  const alloc = allocate(md > 0 ? md : 0, a.pentesters);
  const assignedIds = new Set(a.pentesters.map((p) => p.pentesterId).filter(Boolean));
  const availablePentesters = people.filter((p) => !assignedIds.has(p.sys_user_id));

  const addPentesterWithId = (pentesterId: number) => {
    patch({
      pentesters: [
        ...a.pentesters,
        {
          key: newKey(),
          pentesterId,
          start: defaultRange.start,
          end: defaultRange.end,
          md: "",
        },
      ],
    });
  };

  const apply = () => {
    const errs = check(a);
    setErrors(errs);
    if (errs.length === 0) onSave(a);
  };

  return (
    <Dialog open onOpenChange={(o) => (!o && !saving ? onClose() : undefined)}>
      <DialogContent size="lg" persistent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "Add asset" : `Edit asset ${a.name || ""}`.trim()}</DialogTitle>
          <DialogDescription>
            Fill in the asset and its mandays.
            {canAssign ? " Pentester mandays are split evenly; enter them manually if needed." : ""}
          </DialogDescription>
        </DialogHeader>

        <form
          className="mt-6 flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          {stale ? (
            <Alert tone="warning" title="This asset changed on the server while you were editing" compact>
              Saving is disabled so that change is not overwritten. Close this popup and open the asset again.
            </Alert>
          ) : null}
          {saveError ? (
            <Alert tone="error" title="Could not save the asset" compact>
              {saveError}
            </Alert>
          ) : null}
          {errors.length > 0 ? (
            <Alert tone="error" title="Check these fields" compact>
              <ul className="list-disc pl-5">
                {errors.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          <fieldset disabled={!isNew && !canEditAsset} className="grid min-w-0 gap-3 disabled:opacity-60 sm:grid-cols-12">
            <label className="flex flex-col gap-1 sm:col-span-6">
              <span className="text-caption text-ink-muted">Asset name</span>
              <Input
                aria-label="Asset name"
                value={a.name}
                placeholder="Mobile App"
                onChange={(e) => patch({ name: e.target.value })}
                className="h-9"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3">
              <span className="text-caption text-ink-muted">Type</span>
              <select
                aria-label="Asset type"
                className={sel}
                value={a.type}
                onChange={(e) => patch({ type: e.target.value })}
              >
                {!ASSET_TYPES.some((type) => type === a.type) ? (
                  <option value={a.type}>Unknown type — choose again</option>
                ) : null}
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {assetTypeLabel(t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3">
              <span className="text-caption text-ink-muted">Mandays</span>
              <Input
                aria-label="Asset mandays"
                type="number"
                min={0.5}
                step="0.5"
                value={a.mandays}
                placeholder="20"
                onChange={(e) => patch({ mandays: e.target.value })}
                className="h-9 text-right"
              />
            </label>
            {a.type === "mobile" ? (
              <>
                <label className="flex flex-col gap-1 sm:col-span-4">
                  <span className="text-caption text-ink-muted">Mobile platform</span>
                  <select
                    aria-label="Mobile platform"
                    className={sel}
                    value={attribute("platform")}
                    required
                    onChange={(e) => patchAttribute("platform", e.target.value)}
                  >
                    <option value="" disabled>
                      Choose a platform
                    </option>
                    <option value="android">Android</option>
                    <option value="ios">iOS</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 sm:col-span-8">
                  <span className="text-caption text-ink-muted">Package / Bundle ID</span>
                  <Input
                    aria-label="Package / Bundle ID"
                    value={attribute("package")}
                    maxLength={255}
                    placeholder="com.example.app"
                    onChange={(e) => patchAttribute("package", e.target.value)}
                    className="h-9"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-6">
                  <span className="text-caption text-ink-muted">App version</span>
                  <Input
                    aria-label="App version"
                    value={attribute("app_version")}
                    maxLength={255}
                    placeholder="Example: 1.2.0"
                    onChange={(e) => patchAttribute("app_version", e.target.value)}
                    className="h-9"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1 sm:col-span-7">
                  <span className="text-caption text-ink-muted">
                    {a.type === "api"
                      ? "API base URL"
                      : a.type === "network"
                        ? "Hostname / domain"
                        : "Domain / URL"}
                  </span>
                  <Input
                    aria-label="Domain"
                    value={a.domain}
                    placeholder={
                      a.type === "api"
                        ? "https://api.example.com/v1"
                        : a.type === "network"
                          ? "router.example.com"
                          : "portal.example.com"
                    }
                    onChange={(e) => patch({ domain: e.target.value })}
                    className="h-9"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-5">
                  <span className="text-caption text-ink-muted">IP address</span>
                  <Input
                    aria-label="IP address"
                    value={a.ip}
                    placeholder="10.0.0.1"
                    onChange={(e) => patch({ ip: e.target.value })}
                    className="h-9"
                  />
                </label>
              </>
            )}
          </fieldset>

          {canAssign ? (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-subtle p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-overline uppercase text-ink-muted">Assign pentester</span>
                <span className="flex flex-wrap items-center gap-3 text-caption text-ink-muted">
                  {a.pentesters.length === 0 ? (
                    "No pentester yet"
                  ) : !(md > 0) ? (
                    "Fill in asset mandays to calculate the allocation"
                  ) : (
                    <span className={cn(alloc.remaining < 0 && "font-medium text-error")}>
                      {`Allocated ${fmt(md - alloc.remaining)} of ${fmt(md)} md`}
                      {alloc.remaining > 0
                        ? ` · remaining ${fmt(alloc.remaining)} md`
                        : alloc.remaining < 0
                          ? ` · over ${fmt(-alloc.remaining)} md`
                          : ""}
                    </span>
                  )}
                </span>
              </div>

              {/* Dropdown pemilih tambah pentester */}
              <div className="flex flex-col gap-1">
                <select
                  aria-label="Add pentester"
                  className={sel}
                  value=""
                  disabled={availablePentesters.length === 0}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (id) addPentesterWithId(id);
                  }}
                >
                  <option value="" disabled hidden>
                    + Add pentester
                  </option>
                  <option value="" disabled>
                    {availablePentesters.length === 0
                      ? people.length === 0
                        ? "No pentester data"
                        : "All pentesters have been added"
                      : "+ Add pentester (choose from list)"}
                  </option>
                  {availablePentesters.map((u) => (
                    <option key={u.sys_user_id} value={u.sys_user_id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Kartu daftar pentester yang sudah dipilih */}
              {a.pentesters.map((r, i) => {
                const person = people.find((u) => u.sys_user_id === r.pentesterId);
                const pName =
                  person?.name || (r.pentesterId ? `Pentester ${r.pentesterId}` : "Not selected");
                const share = r.md.trim() !== "" ? num(r.md) : (alloc.shares[i] ?? 0);
                // Penugasan tersimpan hanya bisa diubah atau dilepas dengan centangnya; baris baru bebas.
                const saved = r.mandaysId != null;
                const locked = saved && !canReschedule;
                return (
                  <div
                    key={r.key}
                    className="flex flex-col gap-2.5 rounded-md border border-border bg-surface p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <label className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-caption font-medium text-ink">Pentester {i + 1}</span>
                        <select
                          aria-label={`Pentester ${i + 1} for ${a.name || "new asset"}`}
                          disabled={locked}
                          className={sel}
                          value={r.pentesterId ?? ""}
                          onChange={(e) =>
                            patchRow(r.key, {
                              pentesterId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        >
                          {r.pentesterId ? (
                            <option value={r.pentesterId}>{pName}</option>
                          ) : (
                            <option value="">Choose a pentester</option>
                          )}
                          {availablePentesters.map((u) => (
                            <option key={u.sys_user_id} value={u.sys_user_id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex w-32 shrink-0 flex-col gap-1">
                        <span className="text-caption text-ink-muted">Mandays</span>
                        <Input
                          aria-label={`Pentester mandays ${i + 1}`}
                          disabled={locked}
                          type="number"
                          min={0.5}
                          step="0.5"
                          value={r.md}
                          placeholder={md > 0 ? fmt(alloc.shares[i]!) : "auto"}
                          title="Leave empty to split automatically"
                          onChange={(e) => patchRow(r.key, { md: e.target.value })}
                          className="h-9 text-right"
                        />
                      </label>

                      {!saved || canUnassign ? (
                        <div className="flex flex-col justify-end pt-5">
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon"
                            className="text-ink-muted hover:text-error"
                            aria-label={`Remove pentester ${i + 1}`}
                            onClick={() =>
                              patch({
                                pentesters: a.pentesters.filter((x) => x.key !== r.key),
                              })
                            }
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    {/* Jadwal penugasan: default seluruh rentang proyek, bisa dipersempit. */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-caption text-ink-muted">Start</span>
                        <Input
                          aria-label={`Pentester start ${i + 1}`}
                          disabled={locked}
                          type="date"
                          value={r.start}
                          min={defaultRange.start || undefined}
                          max={defaultRange.end || undefined}
                          onChange={(e) => patchRow(r.key, { start: e.target.value })}
                          className="h-9"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-caption text-ink-muted">End</span>
                        <Input
                          aria-label={`Pentester end ${i + 1}`}
                          disabled={locked}
                          type="date"
                          value={r.end}
                          min={defaultRange.start || undefined}
                          max={defaultRange.end || undefined}
                          onChange={(e) => patchRow(r.key, { end: e.target.value })}
                          className="h-9"
                        />
                      </label>
                    </div>

                    <PentesterScheduleWarnings
                      index={i + 1}
                      projectId={projectId}
                      pentesterId={r.pentesterId}
                      start={r.start}
                      end={r.end}
                      md={share}
                      mandaysId={r.mandaysId}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="quiet" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="solid" loading={saving} disabled={stale}>
              Save asset
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
