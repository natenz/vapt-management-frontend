import { FindingsPanel } from "@/widgets/project-findings-panel";
import { useProject } from "../model/use-project";

/** Tab Temuan: daftar temuan proyek; pencatatan lewat tombol "Tambah finding" di panelnya. */
export function ProjectFindingsTab() {
  const { project } = useProject();
  return project.data ? <FindingsPanel project={project.data} /> : null;
}
