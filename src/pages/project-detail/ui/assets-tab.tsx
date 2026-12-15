import { assetIdentity, assetTypeLabel } from "@/entities/project";
import { UserProfilePopover, toUserProfileInfo } from "@/entities/user";
import { AssetPlanner } from "@/features/asset-planner";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { projectAccess } from "../model/access";
import { useProject } from "../model/use-project";

/**
 * Tab Asset: pengisian asset (yang dicentang boleh), lalu daftar asset beserta pentesternya.
 * Badge "Conflict" per penugasan sudah dihapus (permintaan PM: membingungkan); peringatan jadwal
 * tetap muncul di dialog asset saat menugaskan pentester.
 */
export function ProjectAssetsTab() {
  const { project, access, sysUserId } = useProject();
  const pData = project.data;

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
                        return (
                          <span key={m.mandays_id} className="inline-flex items-center gap-1">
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
