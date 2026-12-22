import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useParams, useSearchParams } from "react-router";
import { isReportReviewer, listAllProjects, statusBetween } from "@/entities/project";
import { useAccess } from "@/entities/session";
import { Alert } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { Field } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { ReportGenerator } from "./report-generator";

/** Menu Reports: pilih proyek, isi form, lihat hasilnya di halaman yang sama. */
export function ReportsIndexPage() {
  const [params, setParams] = useSearchParams();
  const access = useAccess();
  const reviewer = isReportReviewer(access);
  // Pilihan proyek dibuat dari daftar proyek, jadi perlu centang Projects read.
  const canProjects = access.can("projects");
  const { data, isLoading, error } = useQuery({
    queryKey: ["projects", "all"],
    queryFn: listAllProjects,
    enabled: canProjects,
  });

  if (!canProjects) {
    return (
      <EmptyState
        icon={<FileText />}
        title="You do not have access to projects"
        description="Reports are made per project. Ask your Super Admin if you need it."
      />
    );
  }

  const projects = (data?.data ?? [])
    .filter((p) => reviewer || statusBetween(p.status?.status_name, "Initial Report", "Done"))
    .sort((a, b) => a.project_name.localeCompare(b.project_name));
  const selected = projects.find((p) => p.project_id === Number(params.get("project")))?.project_id;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Reports" />
      {error ? <Alert tone="error" title="Could not load">{error.message}</Alert> : null}
      {isLoading ? <Skeleton className="h-96" /> : null}
      {data && projects.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No reports yet"
          description={reviewer ? "No projects to show yet." : "Projects appear here once they reach the Initial Report stage."}
        />
      ) : null}
      {projects.length > 0 ? (
        <ReportGenerator
          projectId={selected}
          projectField={
            <Field label="Project">
              {(f) => (
                <Select
                  value={selected ? String(selected) : ""}
                  onValueChange={(id) =>
                    setParams((prev) => {
                      prev.set("project", id);
                      return prev;
                    }, { replace: true })
                  }
                >
                  <SelectTrigger id={f.id} className="[&>span]:truncate"><SelectValue placeholder="Choose a project" /></SelectTrigger>
                  <SelectContent className="max-h-80">
                    {projects.map((p) => (
                      <SelectItem key={p.project_id} value={String(p.project_id)}>{p.project_name} · {p.client_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          }
        />
      ) : null}
    </div>
  );
}

/** Tab Report di halaman proyek: form yang sama, proyeknya sudah diketahui. */
export function ReportPage() {
  const { projectId } = useParams();
  return (
    <>
      <h2 className="sr-only">Report</h2>
      <ReportGenerator projectId={Number(projectId)} />
    </>
  );
}
