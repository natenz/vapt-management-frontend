import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Bug,
  Building2,
  ClipboardCheck,
  Clock,
  FolderKanban,
  ShieldCheck,
  User as UserIcon,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { currentMonth, getResourceLoad, listActiveProjectDetails } from "@/entities/project";
import { useAccess } from "@/entities/session";
import { listUsers, RoleBadge, toUserProfileInfo, UserProfilePopover, type User } from "@/entities/user";
import {
  ScheduleRangeControls,
  getDefaultScheduleRangeValue,
  type ScheduleRangeValue,
} from "@/features/schedule-range";
import { Alert } from "@/shared/ui/alert";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { DataTable } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { SummaryTile } from "@/shared/ui/summary-tile";
import {
  SegmentedTabsList,
  SegmentedTabsTrigger,
  Tabs,
  TabsContent,
} from "@/shared/ui/tabs";
import { ResourceTimeline } from "@/widgets/resource-timeline";
import {
  PAGE_SIZE_OPTIONS,
  applyResourceFilters,
  getResourceRoleOptions,
  hasAnyFilter,
  parsePageSize,
  parseResourceFilters,
  writePageSize,
  writeResourceFilters,
  type ResourceFilters,
  type ResourceRow,
} from "../model/resource-filters";
import { ResourcesFilterBar } from "./resources-filter-bar";
import { ResourceProjectsCell } from "./resource-projects-cell";
import { hasRole, roleNamesOf } from "@/entities/user";

// Hanya yang bekerja di proyek. Super admin dan tech lead adalah pengelola, bukan resource tim.
const TEAM_ROLES = ["pentester", "technical_writer", "project_manager"] as const;
const roleOf = (u: User) => u.role?.role_name ?? "";
const isTeamMember = (u: User) => roleNamesOf(u).some((r) => (TEAM_ROLES as readonly string[]).includes(r));
const nameOf = (u: User) => u.profile?.full_name ?? u.username;

const columns: ColumnDef<ResourceRow>[] = [
  {
    id: "name",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <UserIcon className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Name</span>
      </span>
    ),
    accessorFn: (r) => nameOf(r.user),
    cell: ({ row }) => {
      const u = row.original.user;
      const profileInfo = toUserProfileInfo(u);

      return (
        <UserProfilePopover user={profileInfo}>
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-xs text-left transition-opacity hover:opacity-80 focus-ring cursor-pointer"
          >
            <Avatar size="sm" className="size-7 text-[11px] shrink-0">
              <AvatarFallback className="bg-surface-subtle font-medium text-ink-secondary">
                {profileInfo.initials || <UserIcon className="size-3.5 text-ink-muted" aria-hidden="true" />}
              </AvatarFallback>
            </Avatar>
            <span className="text-title-sm font-normal text-ink">{profileInfo.name}</span>
          </button>
        </UserProfilePopover>
      );
    },
  },
  {
    id: "role",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <ShieldCheck className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Role</span>
      </span>
    ),
    accessorFn: (r) => roleOf(r.user),
    cell: ({ row }) => <RoleBadge role={roleOf(row.original.user)} />,
  },
  {
    id: "dept",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <Building2 className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Department</span>
      </span>
    ),
    accessorFn: (r) => r.user.profile?.department ?? "-",
  },
  {
    id: "projects",
    header: () => (
      <span className="inline-flex items-center gap-1.5 font-normal normal-case">
        <FolderKanban className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Active projects</span>
      </span>
    ),
    accessorFn: (r) => r.load.projects.length,
    cell: ({ row }) => (
      <ResourceProjectsCell
        user={row.original.user}
        projects={row.original.load.projects}
      />
    ),
  },
  {
    id: "md",
    header: () => (
      <div className="flex items-center justify-end gap-1.5 font-normal normal-case">
        <Clock className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        <span>Mandays this month</span>
      </div>
    ),
    accessorFn: (r) => r.load.mandays,
    meta: { numeric: true },
    cell: ({ row }) => {
      const u = row.original.user;
      if (!hasRole(u, "pentester")) {
        return <div className="text-right text-ink-muted">-</div>;
      }
      const md = row.original.load.mandays ?? 0;
      return (
        <div className="flex justify-end">
          <span
            data-slot="mandays-chip"
            className="inline-flex items-center rounded-xs border-0 bg-surface-subtle px-2 py-0.5 text-xs font-normal text-ink-secondary tabular-nums"
          >
            {md} MD
          </span>
        </div>
      );
    },
  },
];

/** Daftar resource (pentester, tech writer, PM) beserta beban mandays dan proyek aktifnya. Untuk Tech Lead dan Superadmin. */
export function ResourcesPage() {
  const thisMonth = useMemo(() => currentMonth(), []);
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseResourceFilters(searchParams, thisMonth), [searchParams, thisMonth]);
  const pageSize = parsePageSize(searchParams);

  const setFilters = (next: ResourceFilters) =>
    setSearchParams((prev) => writeResourceFilters(next, thisMonth, prev), { replace: true });
  const setPageSize = (next: number) =>
    setSearchParams((prev) => writePageSize(next, prev), { replace: true });

  // Beban dan proyek aktif dihitung dari proyek, jadi perlu centang Projects read.
  const canProjects = useAccess().can("projects");
  const view = canProjects && searchParams.get("tampilan") === "timeline" ? "timeline" : "table";
  const shownColumns = canProjects ? columns : columns.filter((c) => c.id !== "projects" && c.id !== "md");
  const setView = (next: "table" | "timeline") =>
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "timeline") p.set("tampilan", "timeline");
        else p.delete("tampilan");
        return p;
      },
      { replace: true },
    );

  const [schedule, setSchedule] = useState<ScheduleRangeValue>(() =>
    getDefaultScheduleRangeValue(),
  );

  const users = useQuery({ queryKey: ["users", "all"], queryFn: () => listUsers() });
  const load = useQuery({
    queryKey: ["workload", "detail", filters.month],
    queryFn: () => getResourceLoad(filters.month),
    enabled: canProjects,
  });

  const activeProjects = useQuery({
    queryKey: ["projects", "active-details", filters.month],
    queryFn: () => listActiveProjectDetails(filters.month),
    enabled: view === "timeline",
  });

  const allRows = useMemo<ResourceRow[]>(
    () =>
      (users.data ?? [])
        .filter(isTeamMember)
        .map((user) => ({ user, load: load.data?.[user.sys_user_id] ?? { mandays: 0, projects: [] } })),
    [users.data, load.data],
  );

  const filteredRows = useMemo(
    () => applyResourceFilters(allRows, filters),
    [allRows, filters],
  );

  const roleOptions = useMemo(() => getResourceRoleOptions(allRows), [allRows]);
  const isFiltered = hasAnyFilter(filters, thisMonth);

  const count = (role: string) => allRows.filter((r) => hasRole(r.user, role)).length;
  const loading = users.isLoading || load.isLoading;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Resource"
      />
      {users.error ? <Alert tone="error" title="Could not load people">{users.error.message}</Alert> : null}
      {load.error ? <Alert tone="warning" title="Mandays load cannot be calculated yet">{load.error.message}</Alert> : null}
      {!canProjects ? (
        <Alert tone="info" title="Workload is hidden">Mandays, active projects, and the timeline need the Projects read right.</Alert>
      ) : null}
      <section className="grid gap-4 md:grid-cols-4" aria-label="Resource summary">
        <SummaryTile
          icon={<Bug />}
          label="Pentester"
          value={loading ? null : count("pentester")}
          unit="People"
          fill="brand"
          loading={loading}
        />
        <SummaryTile
          icon={<ClipboardCheck />}
          label="Technical Writer"
          value={loading ? null : count("technical_writer")}
          unit="People"
          fill="info"
          loading={loading}
        />
        <SummaryTile
          icon={<FolderKanban />}
          label="Project Manager"
          value={loading ? null : count("project_manager")}
          unit="People"
          fill="warning"
          loading={loading}
        />
        <SummaryTile
          icon={<Users />}
          label="Total"
          value={loading ? null : allRows.length}
          unit="People"
          fill="success"
          loading={loading}
        />
      </section>

      <Tabs
        value={view}
        onValueChange={(v) => setView(v === "timeline" ? "timeline" : "table")}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SegmentedTabsList aria-label="Resource view options" className="self-start">
            <SegmentedTabsTrigger value="table">Team List</SegmentedTabsTrigger>
            {canProjects ? <SegmentedTabsTrigger value="timeline">Workload Timeline</SegmentedTabsTrigger> : null}
          </SegmentedTabsList>

          {view === "timeline" ? (
            <ScheduleRangeControls
              value={schedule}
              onChange={setSchedule}
              className="lg:justify-end"
            />
          ) : null}
        </div>

        <TabsContent value="table" className="mt-0 flex flex-col gap-4">
          <ResourcesFilterBar
            filters={filters}
            defaultMonth={thisMonth}
            onChange={setFilters}
            roleOptions={roleOptions}
            resultCount={filteredRows.length}
            totalCount={allRows.length}
          />

          <DataTable
            columns={shownColumns}
            data={filteredRows}
            noun="people"
            caption="Resource list"
            isLoading={loading}
            pageSize={pageSize}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            onPageSizeChange={setPageSize}
            getRowId={(r) => String(r.user.sys_user_id)}
            initialSorting={canProjects ? [{ id: "md", desc: true }] : []}
            emptyState={
              isFiltered ? (
                <EmptyState
                  icon={<Users />}
                  title="No matching resources"
                  description="Try another keyword or fewer filters."
                  action={
                    <Button
                      variant="quiet"
                      onClick={() => setFilters({ search: "", roles: [], month: thisMonth })}
                    >
                      Reset filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Users />}
                  title="No resources yet"
                  description="Team resource data appears here."
                />
              )
            }
          />
        </TabsContent>

        <TabsContent value="timeline" className="mt-0">
          <ResourceTimeline
            users={(users.data ?? []).filter(isTeamMember)}
            projects={activeProjects.data ?? []}
            schedule={schedule}
            onScheduleChange={setSchedule}
            loadMap={load.data}
            isLoading={users.isLoading || activeProjects.isLoading}
            error={users.error || activeProjects.error}
            onRetry={() => {
              users.refetch();
              activeProjects.refetch();
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
