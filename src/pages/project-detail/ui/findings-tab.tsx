import { useNavigate, useOutletContext } from "react-router";
import { FindingsModal } from "@/widgets/project-findings-panel";
import { useProject } from "../model/use-project";

/** Tab Findings: temuan proyek tampil di modal; menutupnya kembali ke tab sebelumnya. */
export function ProjectFindingsTab() {
  const { project } = useProject();
  const navigate = useNavigate();
  const context = useOutletContext<{ closeTo?: string } | undefined>();
  const data = project.data;
  if (!data) return null;
  return (
    <FindingsModal
      project={data}
      onClose={() => navigate(context?.closeTo ?? `/projects/${data.project_id}`, { replace: true })}
    />
  );
}
