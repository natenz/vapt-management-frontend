import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { listFindings, type Finding } from "@/entities/finding";
import { getProject, type ProjectDetail } from "@/entities/project";
import { getReportForm, listReportComments, listReportParts, type ReportComment, type ReportFormData, type ReportPart } from "@/entities/report";
import { useAccess, useSession } from "@/entities/session";
import { Alert } from "@/shared/ui/alert";
import { Skeleton } from "@/shared/ui/skeleton";
import { reportAccess, type ReportAccess } from "../model/access";
import { useReportCache, type ReportCache } from "../model/use-report-cache";
import { ReportEditor } from "./report-editor";
import { ReportReview } from "./report-review";

/** Halaman ini bisa terbuka lama, jadi datanya diambil ulang saat dibuka dan saat tabnya dilihat lagi. */
const FRESH = { staleTime: 0, refetchOnWindowFocus: true } as const;
const NO_FINDINGS: Finding[] = [];
const NO_COMMENTS: ReportComment[] = [];

export type ReportData = {
  projectId: number;
  form: ReportFormData;
  parts: ReportPart[];
  findings: Finding[];
  findingsError?: string;
  comments: ReportComment[];
  commentsError?: string;
  /** Kosong kalau data proyeknya tidak bisa dimuat. */
  project?: ProjectDetail;
  access: ReportAccess;
  cache: ReportCache;
};

/** Report satu proyek: editor untuk yang boleh mengedit, selain itu layar baca dengan komentar. */
export function ReportScreen({ projectId }: { projectId: number }) {
  const session = useAccess();
  const me = useSession((s) => s.user?.sys_user_id);
  const access = useMemo(() => reportAccess(session, me), [session, me]);
  const cache = useReportCache(projectId);
  const form = useQuery({ queryKey: ["report-form", projectId], queryFn: () => getReportForm(projectId), ...FRESH });
  const parts = useQuery({ queryKey: ["report-parts", projectId], queryFn: () => listReportParts(projectId), ...FRESH });
  const findings = useQuery({ queryKey: ["findings", projectId], queryFn: () => listFindings(projectId), ...FRESH });
  const comments = useQuery({ queryKey: ["report-comments", projectId], queryFn: () => listReportComments(projectId), ...FRESH });
  const project = useQuery({ queryKey: ["project", projectId], queryFn: () => getProject(projectId) });

  const error = (form.data ? null : form.error) ?? (parts.data ? null : parts.error);
  if (error) return <Alert tone="error" title="Report unavailable">{error.message}</Alert>;
  if (!form.data || !parts.data || findings.isPending || comments.isPending || project.isPending) return <Skeleton className="h-96" />;
  const data: ReportData = {
    projectId,
    form: form.data,
    parts: parts.data,
    findings: findings.data ?? NO_FINDINGS,
    findingsError: findings.data ? undefined : findings.error?.message,
    comments: comments.data ?? NO_COMMENTS,
    commentsError: comments.data ? undefined : comments.error?.message,
    project: project.data,
    access,
    cache,
  };
  return access.editor ? <ReportEditor {...data} /> : <ReportReview {...data} />;
}
