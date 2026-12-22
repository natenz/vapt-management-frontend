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
import { ReportEditor } from "./report-editor";

/** Editor menyimpan isian dan membuat file, keduanya dengan hak print. */
function CannotPrint() {
  return (
    <EmptyState
      icon={<FileText />}
      title="You cannot write reports"
      description="Ask your Super Admin for the print right on Report."
    />
  );
}

/** Menu Reports: pilih proyek, lalu tulis report-nya di halaman yang sama. */
export function ReportsIndexPage() {
  const [params, setParams] = useSearchParams();
  const access = useAccess();
  const reviewer = isReportReviewer(access);
  // Pilihan proyek dibuat dari daftar proyek, jadi perlu centang Projects read.
  const canProjects = access.can("projects");
  const canPrint = access.can("report", "can_print");
  const { data, isLoading, error } = useQuery({
    queryKey: ["projects", "all"],
    queryFn: listAllProjects,
    enabled: canProjects && canPrint,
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
  if (!canPrint) return <CannotPrint />;

  const projects = (data?.data ?? [])
    .filter((p) => reviewer || statusBetween(p.status?.status_name, "Initial Report", "Done"))
    .sort((a, b) => a.project_name.localeCompare(b.project_name));
  const selected = projects.find((p) => p.project_id === Number(params.get("project")))?.project_id;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reports"
        action={projects.length > 0 ? (
          <Field label="Project" className="w-full gap-1 sm:w-96">
            {(f) => (
              <Select
                value={selected ? String(selected) : ""}
                // Bagian dan asset yang dibuka milik proyek sebelumnya.
                onValueChange={(id) => setParams({ project: id }, { replace: true })}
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
        ) : undefined}
      />
      {error ? <Alert tone="error" title="Could not load">{error.message}</Alert> : null}
      {isLoading ? <Skeleton className="h-96" /> : null}
      {data && projects.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No reports yet"
          description={reviewer ? "No projects to show yet." : "Projects appear here once they reach the Initial Report stage."}
        />
      ) : null}
      {selected !== undefined ? <ReportEditor key={selected} projectId={selected} /> : null}
      {projects.length > 0 && selected === undefined ? (
        <EmptyState icon={<FileText />} title="Choose a project" description="Its report opens here, with the preview next to it." />
      ) : null}
    </div>
  );
}

/** Tab Report di halaman proyek: editor yang sama, proyeknya sudah diketahui. */
export function ReportPage() {
  const { projectId } = useParams();
  const canPrint = useAccess().can("report", "can_print");
  return (
    <>
      <h2 className="sr-only">Report</h2>
      {canPrint ? <ReportEditor key={projectId} projectId={Number(projectId)} /> : <CannotPrint />}
    </>
  );
}
