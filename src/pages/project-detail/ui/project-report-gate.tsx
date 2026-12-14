import { FileText } from "lucide-react";
import type { ReactNode } from "react";
import { canOpenReport } from "@/entities/project";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import { useProject } from "../model/use-project";

/** Tab Report yang belum dibuka juga tidak boleh tampil hanya karena alamatnya diketik. */
export function ProjectReportGate({ children }: { children: ReactNode }) {
  const { project, access } = useProject();
  if (!project.data) return <Skeleton className="h-64" />;
  if (!canOpenReport(access, project.data.status?.status_name ?? "Draft")) {
    return (
      <EmptyState
        icon={<FileText />}
        title="The report is not open yet"
        description="It opens when the project reaches the Initial Report stage."
      />
    );
  }
  return <>{children}</>;
}
