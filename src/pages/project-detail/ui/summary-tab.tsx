import { CalendarRange, Clock, Info, Layers, UserCheck } from "lucide-react";
import { useMemo } from "react";
import { PROJECT_STATUSES } from "@/entities/project";
import { TeamResourcesPopover, UserProfilePopover, toUserProfileInfo } from "@/entities/user";
import { DeleteProject } from "@/features/delete-project";
import { EditProjectMandays } from "@/features/edit-project-mandays";
import { fmtDate, fmtRange } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Progress } from "@/shared/ui/progress";
import { Stepper } from "@/shared/ui/stepper";
import { TeamSidebar } from "@/widgets/project-team-sidebar";
import { advanceBlockReason, NEXT, projectAccess } from "../model/access";
import { useProject } from "../model/use-project";
import { ProjectScopeCard } from "./scope-card";
import { projectStatusLabel } from "@/shared/lib/status-label";
import { plural } from "@/shared/lib/plural";

/** Tab Ringkasan: angka pokok proyek, stage yang berjalan, serta tim dan mandays-nya. */
export function ProjectSummaryTab() {
  const { project, access, sysUserId } = useProject();
  const pData = project.data;

  const pmProfile = useMemo(
    () => (pData?.pm ? toUserProfileInfo(pData.pm, "Project Manager") : null),
    [pData?.pm],
  );

  const teamProfiles = useMemo(() => {
    if (!pData?.resources) return [];
    const list = pData.resources.map((r) => {
      const sysUser = r.user?.sys_user;
      return toUserProfileInfo(
        sysUser ?? {
          sys_user_id: r.user_id,
          username: r.user?.full_name?.toLowerCase().replace(/\s+/g, ".") ?? `user.${r.user_id}`,
          profile: { user_id: r.user_id, full_name: r.user?.full_name ?? `User ${r.user_id}` },
        },
        r.user?.full_name ?? `User ${r.user_id}`,
      );
    });
    return Array.from(new Map(list.map((m) => [m.id ?? m.name, m])).values());
  }, [pData?.resources]);

  if (!pData) return null;

  const p = pData;
  const { current, canDeleteProject } = projectAccess(p, access, sysUserId);
  const statusIndex = Math.max(0, PROJECT_STATUSES.indexOf(current as (typeof PROJECT_STATUSES)[number]));
  const next = NEXT[current];
  const blockReason = advanceBlockReason(p, current);
  // Tahap yang lewat tanggal selesai tapi tidak maju sendiri: tahap manual (Remediasi/Retesting), atau tahap
  // otomatis yang tertahan syarat (BE AutoAdvance tidak melompati syarat, mis. Scoping tanpa pentester).
  const currentStage = p.stages?.find((s) => s.stage_name === current);
  const overdue = currentStage?.end_date && currentStage.end_date.slice(0, 10) < new Date().toISOString().slice(0, 10);
  const late = next && overdue && (!next.auto || blockReason) ? currentStage!.end_date! : null;

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border lg:grid-cols-4">
        {/* 1. Rentang tanggal */}
        <div className="flex flex-col gap-1.5 bg-surface p-4">
          <dt className="flex items-center gap-1.5 text-caption text-ink-muted">
            <CalendarRange className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>Date range</span>
          </dt>
          <dd className="text-title-sm text-ink tabular">{fmtRange(p.start_date, p.end_date)}</dd>
        </div>

        {/* 2. Project Manager */}
        <div className="flex flex-col gap-1.5 bg-surface p-4">
          <dt className="flex items-center gap-1.5 text-caption text-ink-muted">
            <UserCheck className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>Project Manager</span>
          </dt>
          <dd className="mt-0.5">
            {p.pm && pmProfile ? (
              <UserProfilePopover user={pmProfile}>
                <button
                  type="button"
                  className="group inline-flex items-center gap-2 rounded-xs -ml-1 px-1 py-0.5 text-left transition-colors hover:bg-surface-subtle focus-ring"
                  aria-label={`View Project Manager profile ${pmProfile.name}`}
                >
                  <Avatar size="sm" className="size-6 text-[10px] shrink-0 border border-border">
                    <AvatarFallback className="text-[10px] font-normal bg-surface-subtle text-ink">
                      {pmProfile.initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col min-w-0">
                    <span className="text-body-sm font-medium text-ink truncate group-hover:text-brand transition-colors">
                      {pmProfile.name}
                    </span>
                    {pmProfile.username ? (
                      <span className="text-[11px] text-ink-muted truncate">@{pmProfile.username}</span>
                    ) : null}
                  </div>
                </button>
              </UserProfilePopover>
            ) : (
              <span className="text-title-sm text-ink-muted">-</span>
            )}
          </dd>
        </div>

        {/* 3. Total mandays */}
        <div className="flex flex-col gap-1.5 bg-surface p-4">
          <dt className="flex items-center gap-1.5 text-caption text-ink-muted">
            <Clock className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>Project mandays</span>
          </dt>
          <dd className="flex flex-col gap-1.5">
            <span className="text-title-sm text-ink tabular">{p.projected_mandays > 0 ? `${p.projected_mandays} md` : "Not set"}</span>
            <span className="text-caption text-ink-muted">Used by assets: <span className="tabular">{p.total_mandays} md</span></span>
            <EditProjectMandays project={p} />
          </dd>
        </div>

        {/* 4. Aset / anggota tim */}
        <div className="flex flex-col gap-1.5 bg-surface p-4">
          <dt className="flex items-center gap-1.5 text-caption text-ink-muted">
            <Layers className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>Assets & Team Members</span>
          </dt>
          <dd className="flex flex-wrap items-center justify-between gap-2 mt-0.5">
            <span className="text-body-sm font-normal text-ink tabular">
              {plural((p.assets ?? []).length, "asset")} · {plural(teamProfiles.length, "person", "people")}
            </span>
            {teamProfiles.length > 0 ? (
              <TeamResourcesPopover members={teamProfiles}>
                <button
                  type="button"
                  className="group inline-flex items-center gap-1 rounded-xs -mr-1 px-1.5 py-0.5 text-left transition-colors hover:bg-surface-subtle focus-ring"
                  aria-label="View project team profiles"
                >
                  <div className="flex items-center -space-x-1.5 overflow-hidden">
                    {teamProfiles.slice(0, 3).map((m, i) => (
                      <Avatar
                        key={m.id ?? i}
                        size="sm"
                        className="size-5 text-[9px] shrink-0 border border-surface"
                        title={`${m.name} (${m.role ?? "Members"})`}
                      >
                        <AvatarFallback className="text-[9px] font-normal bg-surface-subtle text-ink">
                          {m.initials}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                    {teamProfiles.length > 3 ? (
                      <span className="flex size-5 items-center justify-center rounded-full border border-surface bg-surface-subtle text-[8px] font-normal text-ink-muted">
                        +{teamProfiles.length - 3}
                      </span>
                    ) : null}
                  </div>
                  <span className="inline-flex items-center gap-0.5 rounded-xs border border-border bg-surface px-1.5 py-0.5 text-[11px] font-normal text-ink-secondary shadow-xs opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100">
                    <Info className="size-3 text-ink-muted" aria-hidden="true" />
                    <span>Info</span>
                  </span>
                </button>
              </TeamResourcesPopover>
            ) : null}
          </dd>
        </div>
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          <section aria-label="Project stage" className="flex flex-col gap-5 rounded-md border border-border bg-surface p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-title-md text-ink">Project stage</h2>
              <span className="text-body-sm text-ink-muted">
                {statusIndex < 2 ? `${current}: not kicked off yet` : `Today ${fmtDate(new Date().toISOString())}`}
              </span>
            </div>
            <Progress value={(statusIndex / (PROJECT_STATUSES.length - 1)) * 100} aria-label="Project progress" />
            <Stepper
              steps={PROJECT_STATUSES.map((s) => ({ id: s, label: projectStatusLabel(s) }))}
              currentIndex={statusIndex}
              allDone={current === "Done"}
            />
            {late ? (
              <Alert tone="warning" title={`Stage ${projectStatusLabel(current)} behind schedule`}>
                Should have finished {fmtDate(late)}.{" "}
                {next?.auto && blockReason
                  ? `Cannot advance automatically yet: ${blockReason}`
                  : "This stage waits for a manual action, so it does not advance automatically."}
              </Alert>
            ) : null}
          </section>
          <ProjectScopeCard project={p} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-caption text-ink-muted">{p.updated_at ? `Updated ${fmtDate(p.updated_at)}` : ""}</span>
            {canDeleteProject ? <DeleteProject project={p} /> : null}
          </div>
        </div>
        <TeamSidebar project={p} />
      </div>
    </div>
  );
}
