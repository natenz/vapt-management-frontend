import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useMemo } from "react";
import { getCalendar, warningShort } from "@/entities/calendar";
import { assetIdentity, assetTypeLabel } from "@/entities/project";
import { UserProfilePopover, toUserProfileInfo } from "@/entities/user";
import { AssetPlanner } from "@/features/asset-planner";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { projectAccess } from "../model/access";
import { useProject } from "../model/use-project";

/** Tab Asset: pengisian asset (yang dicentang boleh), lalu daftar asset beserta pentester dan peringatan jadwalnya. */
export function ProjectAssetsTab() {
  const { id, project, access, sysUserId } = useProject();
  const pData = project.data;

  // Peringatan bentrok per penugasan (proyek lain, MD > hari kerja). Hanya peringatan, tidak memblokir.
  const scheduleFrom = pData?.start_date?.slice(0, 10);
  const scheduleTo = pData?.end_date?.slice(0, 10);
  const schedule = useQuery({
    queryKey: ["calendar", "project", id, scheduleFrom, scheduleTo],
    queryFn: () => getCalendar({ from: scheduleFrom!, to: scheduleTo!, project_id: id }),
    enabled: Boolean(scheduleFrom && scheduleTo) && access.can("calendar"),
    retry: false,
  });
  const warningsByMandays = useMemo(() => {
    const out = new Map<number, string[]>();
    for (const p of schedule.data?.people ?? []) {
      for (const b of p.bookings) if (b.warnings.length > 0) out.set(b.mandays_id, b.warnings);
    }
    return out;
  }, [schedule.data]);

  if (!pData) return null;

  const p = pData;
  const { canEditAssets, canAssign, canAddAssets, canDeleteAssets, canReschedule, canUnassign } = projectAccess(p, access, sysUserId);

  return (
    <div className="flex flex-col gap-6">
      {canEditAssets || canAddAssets || canDeleteAssets || canAssign ? (
        <AssetPlanner
          project={p}
          canAssign={canAssign}
          canAdd={canAddAssets}
          canEdit={canEditAssets}
          canDelete={canDeleteAssets}
          canReschedule={canReschedule}
          canUnassign={canUnassign}
        />
      ) : null}

      <section aria-label="Asset">
        <div className="flex flex-col gap-3 rounded-md border border-border bg-surface p-6">
          <h2 className="text-title-md text-ink">Asset <span className="text-body-sm text-ink-muted">({p.total_mandays} mandays)</span></h2>
          {p.assets.length === 0 ? <p className="text-body-sm text-ink-muted">No assets yet. The Project Manager fills them in.</p> : (
            <ul className="flex flex-col divide-y divide-border">
              {p.assets.map((a) => {
                // Mandays per pentester = baris trx_mandays aset ini, bukan total aset.
                const rows = p.mandays.filter((m) => m.asset_id === a.assets_id);
                const left = Math.round((a.mandays - rows.reduce((n, m) => n + m.allocated_mandays, 0)) * 100) / 100;
                return (
                  <li key={a.assets_id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <span className="flex flex-col">
                      <span className="text-title-sm text-ink">{a.asset_name}</span>
                      <span className="text-body-sm text-ink-muted">{assetTypeLabel(a.asset_type)} · {assetIdentity(a)}</span>
                    </span>
                    <span className="flex flex-col items-end text-body-sm text-ink-secondary tabular">
                      <span>{a.mandays} md</span>
                      {rows.length === 0 ? <span className="text-ink-muted">no pentester yet</span> : rows.map((m) => {
                        const pentesterProfile = toUserProfileInfo(m.pentester, `User ${m.pentester_id}`);
                        const warnings = warningsByMandays.get(m.mandays_id);
                        return (
                          <span key={m.mandays_id} className="inline-flex items-center gap-1">
                          {warnings ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-xs bg-error-bg px-1.5 py-0.5 text-caption text-error"
                              title={warnings.map(warningShort).join(", ")}
                            >
                              <AlertTriangle className="size-3" aria-hidden />
                              Conflict
                            </span>
                          ) : null}
                          <UserProfilePopover user={pentesterProfile} align="end">
                            <button
                              type="button"
                              className="group inline-flex items-center gap-1.5 rounded-xs px-1 py-0.5 text-caption text-ink-muted hover:bg-surface-subtle hover:text-ink focus-ring transition-colors"
                              aria-label={`View pentester profile ${pentesterProfile.name}`}
                            >
                              <Avatar size="sm" className="size-4.5 text-[9px] shrink-0 border border-border">
                                <AvatarFallback className="text-[9px] font-normal bg-surface-subtle text-ink">
                                  {pentesterProfile.initials}
                                </AvatarFallback>
                              </Avatar>
                              <span className="font-medium group-hover:text-brand transition-colors">
                                {pentesterProfile.name}
                              </span>
                              <span className="text-ink-secondary">· {m.allocated_mandays} md</span>
                            </button>
                          </UserProfilePopover>
                          </span>
                        );
                      })}
                      {rows.length > 0 && left > 0 ? <span className="text-caption text-warning">not allocated yet {left} md</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
