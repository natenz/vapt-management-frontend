import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import type { ReactNode } from "react";
import {
  downloadReportDocx,
  getReportForm,
  getReportPdf,
  reportFileName,
  saveReportForm,
  type ReportForm,
} from "@/entities/report";
import { useAccess } from "@/entities/session";
import { ApiError } from "@/shared/api";
import { Alert } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import { ReportFields } from "./report-fields";
import { ReportPreview, type PreviewFile } from "./report-preview";

/** Satu permintaan report: proyeknya, asset-nya (kosong = seluruh proyek), dan isian form saat tombol dipencet. */
export type ReportRequest = {
  projectId: number;
  projectName: string;
  asset?: { id: number; name: string };
  form: ReportForm;
};

/** Konverter PDF tidak terpasang, mati, atau terlalu lama (502 dan 504 dari nginx di depannya). */
const converterDown = (error: unknown) => error instanceof ApiError && [502, 503, 504].includes(error.status);

async function createPreview({ projectId, asset, form }: ReportRequest): Promise<PreviewFile> {
  await saveReportForm(projectId, form);
  try {
    return { kind: "pdf", file: await getReportPdf(projectId, asset?.id) };
  } catch (error) {
    if (!converterDown(error)) throw error;
    return { kind: "docx", file: await downloadReportDocx(projectId, asset?.id) };
  }
}

async function downloadWord({ projectId, projectName, asset, form }: ReportRequest) {
  await saveReportForm(projectId, form);
  const url = URL.createObjectURL(await downloadReportDocx(projectId, asset?.id));
  const link = document.createElement("a");
  link.href = url;
  link.download = reportFileName(form, projectName, asset?.name);
  link.click();
  URL.revokeObjectURL(url);
}

/** Form report dan preview-nya bersebelahan. Tanpa proyek hanya pilihan proyek yang tampil. */
export function ReportGenerator({ projectId, projectField }: { projectId?: number; projectField?: ReactNode }) {
  // Form disimpan dan file dibuat dengan hak print.
  const canPrint = useAccess().can("report", "can_print");
  const { data, error } = useQuery({
    queryKey: ["report-form", projectId],
    queryFn: () => getReportForm(projectId!),
    enabled: canPrint && projectId !== undefined,
    // Isian yang sedang diketik tidak boleh tertimpa, dan membuka halaman lagi selalu mulai dari data terbaru.
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const preview = useMutation({ mutationFn: createPreview });
  const download = useMutation({ mutationFn: downloadWord });

  if (!canPrint) {
    return (
      <EmptyState
        icon={<FileText />}
        title="You cannot generate reports"
        description="Ask your Super Admin for the print right on Report."
      />
    );
  }

  // Hasil milik proyek yang dipilih sebelumnya tidak ditampilkan, walau baru selesai sekarang.
  const shown = preview.variables?.projectId === projectId ? preview : undefined;
  const downloadError = download.variables?.projectId === projectId ? download.error : null;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5">
        {projectField}
        {error ? <Alert tone="error" title="Report unavailable">{error.message}</Alert> : null}
        {projectId !== undefined && !data && !error ? <Skeleton className="h-96" /> : null}
        {data ? (
          <ReportFields
            key={data.project.project_id}
            data={data}
            previewed={shown?.isSuccess ? shown.variables : undefined}
            previewing={Boolean(shown?.isPending)}
            downloading={download.isPending}
            onPreview={(request) => preview.mutate(request)}
            onDownload={(request) => download.mutate(request)}
          />
        ) : null}
        {downloadError ? <Alert tone="error" title="Report download failed">{downloadError.message}</Alert> : null}
      </div>
      <ReportPreview
        pending={Boolean(shown?.isPending)}
        error={shown?.error?.message}
        preview={shown?.data}
        title={shown?.variables ? `${shown.variables.form.report_type} · ${shown.variables.asset?.name ?? shown.variables.projectName}` : ""}
      />
    </div>
  );
}
