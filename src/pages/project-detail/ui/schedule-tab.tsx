import { ProjectGanttSection } from "@/widgets/project-gantt-section";
import { projectAccess } from "../model/access";
import { useProject } from "../model/use-project";

/** Tab Jadwal: timeline pengujian dan hari libur proyek. */
export function ProjectScheduleTab() {
  const { project, access, sysUserId } = useProject();
  if (!project.data) return null;
  return <ProjectGanttSection project={project.data} canEdit={projectAccess(project.data, access, sysUserId).canEditSchedule} />;
}
