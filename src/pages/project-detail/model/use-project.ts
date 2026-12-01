import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { getProject } from "@/entities/project";
import { useSession } from "@/entities/session";

/** Proyek pada URL beserta pengguna yang membukanya. Layout dan semua tab berbagi cache yang sama. */
export function useProject() {
  const { projectId } = useParams();
  const id = Number(projectId);
  const project = useQuery({ queryKey: ["project", id], queryFn: () => getProject(id), enabled: Number.isFinite(id) });
  const role = useSession((s) => s.user?.role?.role_name ?? "");
  const sysUserId = useSession((s) => s.user?.sys_user_id);
  return { id, project, role, sysUserId };
}
