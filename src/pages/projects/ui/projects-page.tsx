import { useQuery } from "@tanstack/react-query";
import { FolderKanban, Boxes, Building2, CalendarCheck, CalendarDays, Clock, ShieldAlert, Users } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import {
  listAllProjects,
  listStatuses,
  ProjectStatusBadge,
  type Project,
} from "@/entities/project";
import { useAccess, useSession } from "@/entities/session";
import { CreateProjectButton } from "@/widgets/create-project-wizard";
import { ProjectMetricsSection, type ScheduleView } from "@/widgets/project-metrics-section";
import { ProjectTimeline } from "@/widgets/project-timeline";
import { fmtDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { DataTable } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Alert } from "@/shared/ui/alert";
import {
  EMPTY_PROJECT_FILTERS,
  PAGE_SIZE_OPTIONS,
  applyProjectFilters,
  getClientOptions,
  getStatusOptions,
  hasAnyFilter,
  parsePageSize,
  parseProjectFilters,
  writePageSize,
  writeProjectFilters,
  type ProjectFilters,
} from "../model/project-filters";
import { ProjectAssetsCell } from "./project-assets-cell";
import { ProjectResourcesCell } from "./project-resources-cell";
import { ProjectsFilterBar } from "./projects-filter-bar";

export function ProjectsPage({ startCreating = false }: {
  /** Alamat /projects/new: wizard "Create Project Template" langsung terbuka di atas daftar. */
  startCreating?: boolean;
}) {
  // Filter & ukuran halaman disimpan di URL agar bisa dibagikan dan bertahan saat kembali
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseProjectFilters(searchParams), [searchParams]);
  const pageSize = parsePageSize(searchParams);

  const setFilters = (next: ProjectFilters) =>
    setSearchParams((prev) => writeProjectFilters(next, prev), { replace: true });
  const setPageSize = (next: number) =>
    setSearchParams((prev) => writePageSize(next, prev), { replace: true });

  // Tampilan halaman: Overview (grafik + tabel) atau Timeline (konten lain disembunyikan)
  const view: ScheduleView = searchParams.get("tampilan") === "timeline" ? "timeline" : "overview";
  const setView = (next: ScheduleView) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === "timeline") params.set("tampilan", "timeline");
        else params.delete("tampilan");
        return params;
      },
      { replace: true },
    );

  const navigate = useNavigate();
  const access = useAccess();
  const currentUserId = useSession((s) => s.user?.sys_user_id);
  // Yang bekerja di proyek menyebutnya "Projects"; kolom PM tidak perlu bagi PM sendiri; yang cuma melihat proyek
  // yang ditugaskan kepadanya (cakupan assigned) tidak butuh keterangan "Projects you can open".
  const projectLabel = access.can("projects") ? "Projects" : "Project";
  const hidesProjectDescription = access.scope === "assigned";
  const projectNoun = "projects";
  const includePm = access.scope !== "own_pm";

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["projects", "all"],
    queryFn: listAllProjects,
  });
  const { data: statuses } = useQuery({
    queryKey: ["statuses"],
    queryFn: listStatuses,
  });

  const allProjects = useMemo(() => data?.data ?? [], [data]);
  const filteredProjects = useMemo(
    () => applyProjectFilters(allProjects, filters),
    [allProjects, filters],
  );
  const statusOptions = useMemo(() => getStatusOptions(allProjects), [allProjects]);
  const clientOptions = useMemo(() => getClientOptions(allProjects), [allProjects]);
  const isFiltered = hasAnyFilter(filters);

  const columns = useMemo<ColumnDef<Project>[]>(() => {
    return [
      {
        accessorKey: "project_name",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <FolderKanban className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>{projectLabel}</span>
          </span>
        ),
        cell: ({ row }) => (
          <Link
            to={`/projects/${row.original.project_id}`}
            className="rounded-xs text-title-sm font-normal text-ink focus-ring hover:text-brand"
          >
            {row.original.project_name}
          </Link>
        ),
      },
      {
        accessorKey: "client_name",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Building2 className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Client</span>
          </span>
        ),
      },
      {
        id: "assets",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Boxes className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Assets</span>
          </span>
        ),
        enableSorting: false,
        cell: ({ row }) => <ProjectAssetsCell project={row.original} />,
      },
      {
        // Tanggal ISO diurutkan sebagai teks; yang kosong jatuh di ujung.
        id: "start_date",
        accessorFn: (p) => p.start_date ?? "",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <CalendarDays className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Start date</span>
          </span>
        ),
        cell: ({ row }) => <span className="whitespace-nowrap">{fmtDate(row.original.start_date)}</span>,
      },
      {
        id: "end_date",
        accessorFn: (p) => p.end_date ?? "",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <CalendarCheck className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>End date</span>
          </span>
        ),
        cell: ({ row }) => <span className="whitespace-nowrap">{fmtDate(row.original.end_date)}</span>,
      },
      {
        accessorKey: "total_mandays",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Clock className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Mandays</span>
          </span>
        ),
        meta: { numeric: true },
      },
      {
        id: "resources",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Users className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Resources</span>
          </span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <ProjectResourcesCell
            project={row.original}
            currentUserId={currentUserId}
            includePm={includePm}
          />
        ),
      },
      {
        id: "status",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <ShieldAlert className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Status</span>
          </span>
        ),
        accessorFn: (p) => p.status?.status_name ?? "-",
        cell: ({ row }) => <ProjectStatusBadge name={row.original.status?.status_name} size="sm" />,
      },
    ];
  }, [includePm, currentUserId, projectLabel]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={projectLabel}
        description={hidesProjectDescription ? undefined : "Projects you can open."}
        action={
          access.can("projects", "can_create") ? (
            <CreateProjectButton startOpen={startCreating} onClose={startCreating ? () => navigate("/projects", { replace: true }) : undefined} />
          ) : undefined
        }
      />
      {error && view === "overview" ? (
        <Alert tone="error" title={`Could not load ${projectNoun}`}>
          {error.message}
        </Alert>
      ) : null}

      {/* Dark Line Chart Card with VAPT Red Gradient (Project Schedule Overview) */}
      <ProjectMetricsSection
        projects={allProjects}
        statuses={statuses}
        isLoading={isLoading}
        view={view}
        onViewChange={setView}
        projectNoun={projectNoun}
        renderTimeline={({ schedule, onScheduleChange }) => (
          // Memakai data kueri yang sama dengan Overview: tanpa request tambahan
          <ProjectTimeline
            projects={allProjects}
            schedule={schedule}
            onScheduleChange={onScheduleChange}
            isLoading={isLoading}
            error={error}
            onRetry={() => void refetch()}
          />
        )}
      />

      {view === "overview" ? (
        <div className="flex flex-col gap-4">
          <ProjectsFilterBar
            filters={filters}
            onChange={setFilters}
            statusOptions={statusOptions}
            clientOptions={clientOptions}
            resultCount={filteredProjects.length}
            totalCount={allProjects.length}
            projectNoun={projectNoun}
          />
          <DataTable
            // Delapan kolom: padding sel dirapatkan supaya muat di layar laptop tanpa geser.
            className="[&_td]:px-2 [&_th]:px-2 2xl:[&_td]:px-3 2xl:[&_th]:px-3"
            columns={columns}
            data={filteredProjects}
            noun={projectNoun}
            caption={`${projectLabel} list`}
            isLoading={isLoading}
            pageSize={pageSize}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            onPageSizeChange={setPageSize}
            getRowId={(p) => String(p.project_id)}
            onRowClick={(p) => navigate(`/projects/${p.project_id}`)}
            getRowAriaLabel={(p) => `Open ${p.project_name}`}
            emptyState={
              isFiltered ? (
                <EmptyState
                  icon={<FolderKanban />}
                  title={`No matching ${projectNoun}`}
                  description="Try another keyword or fewer active filters."
                  action={
                    <Button variant="quiet" onClick={() => setFilters(EMPTY_PROJECT_FILTERS)}>
                      Reset filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<FolderKanban />}
                  title={`No ${projectNoun} yet`}
                  description={`The ${projectNoun} you can open appear here.`}
                />
              )
            }
          />
        </div>
      ) : null}
    </div>
  );
}
