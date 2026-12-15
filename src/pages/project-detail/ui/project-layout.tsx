import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useLocation, useMatch, useOutlet } from "react-router";
import { listFindings } from "@/entities/finding";
import { changeProjectStatus, listStatuses, ProjectStatusBadge } from "@/entities/project";
import { fmtRange } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";
import { advanceBlockReason, canAdvanceStatus, NEXT, projectAccess } from "../model/access";
import { useProject } from "../model/use-project";
import { ProjectTabs } from "./project-tabs";
import { ProjectSummaryTab } from "./summary-tab";
import { projectStatusLabel } from "@/shared/lib/status-label";

/** Kerangka halaman proyek: judul, tombol status, dan sub menu tetap tampil; isi tab di bawahnya. */
export function ProjectLayout() {
  const { id, project, access, sysUserId } = useProject();
  const queryClient = useQueryClient();
  const statuses = useQuery({ queryKey: ["statuses"], queryFn: listStatuses });
  // Hanya membaca cache untuk label tab; yang memuat daftarnya tab Temuan.
  const findings = useQuery({ queryKey: ["findings", id], queryFn: () => listFindings(id), enabled: false });

  const advance = useMutation({
    mutationFn: (statusId: number) => changeProjectStatus(id, statusId),
    onSuccess: (p) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      notify.success("Status updated", { description: `Now: ${projectStatusLabel(p.status?.status_name ?? "-")}` });
      void queryClient.invalidateQueries({ queryKey: ["project", id] });
    },
  });

  // Tab Findings adalah modal: tab yang terakhir dibuka tetap digambar di belakangnya.
  const findingsOpen = useMatch("/projects/:projectId/findings") !== null;
  const { pathname } = useLocation();
  const lastTab = useRef<{ path?: string; element: ReactNode }>({ element: null });
  const outlet = useOutlet({ closeTo: lastTab.current.path });
  if (!findingsOpen) lastTab.current = { path: pathname, element: outlet };

  if (project.isLoading) return <Skeleton className="h-96" />;
  if (project.error || !project.data) {
    return <Alert tone="error" title="Project not found">{project.error?.message ?? "You do not have access to this project."}</Alert>;
  }

  const p = project.data;
  const { current, canOpenReport } = projectAccess(p, access, sysUserId);
  const next = NEXT[current];
  const nextStatus = statuses.data?.find((s) => s.status_name === next?.to);
  const backStatus = statuses.data?.find((s) => s.status_name === next?.back?.to);
  const canAdvance = Boolean(next && nextStatus && canAdvanceStatus(p, access, sysUserId));
  const blockReason = advanceBlockReason(p, current);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={p.project_name}
        badge={<ProjectStatusBadge name={current} size="sm" />}
        description={`${p.client_name} · ${fmtRange(p.start_date, p.end_date)} · PM: ${p.pm?.profile?.full_name ?? p.pm?.username ?? "-"}`}
        action={
          canAdvance ? (
            <div className="flex flex-col items-end gap-1">
              <Button
                variant="solid"
                trailingIcon={<ArrowRight />}
                loading={advance.isPending}
                disabled={Boolean(blockReason)}
                title={blockReason ?? undefined}
                onClick={() => nextStatus && advance.mutate(nextStatus.status_process_id)}
              >
                {next!.label}
              </Button>
              {next?.back && backStatus ? (
                <Button variant="outline" loading={advance.isPending} onClick={() => advance.mutate(backStatus.status_process_id)}>
                  {next.back.label}
                </Button>
              ) : null}
              {blockReason ? (
                <span className="text-caption text-ink-muted">{blockReason}</span>
              ) : next?.auto ? (
                <span className="text-caption text-ink-muted">Advances automatically after this stage's date passes.</span>
              ) : null}
            </div>
          ) : null
        }
      />

      {advance.error ? (
        <Alert tone="error" title="The status cannot be changed yet">
          {advance.error.message}
        </Alert>
      ) : null}

      <ProjectTabs projectId={id} canOpenReport={canOpenReport} findingCount={findings.data?.length} />

      {/* Dua posisi tetap supaya tab di belakang tidak dipasang ulang saat modal dibuka. */}
      {findingsOpen ? lastTab.current.element ?? <ProjectSummaryTab /> : outlet}
      {findingsOpen ? outlet : null}
    </div>
  );
}
