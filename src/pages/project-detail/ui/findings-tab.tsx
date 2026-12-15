import { FindingsPanel } from "@/widgets/project-findings-panel";
import { useProject } from "../model/use-project";

/** Tab Findings: daftar temuan proyek; detail dan formnya dibuka di modal. */
export function ProjectFindingsTab() {
  const { project } = useProject();
  return project.data ? <FindingsPanel project={project.data} /> : null;
}
