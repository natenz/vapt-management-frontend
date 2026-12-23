import { useMutation } from "@tanstack/react-query";
import { downloadReportDocx, getReportPdf, reportFileName, type ReportAsset, type ReportFormData } from "@/entities/report";

export type DownloadKind = "docx" | "pdf";

/** Mengunduh seluruh report. `before` menyimpan yang belum tersimpan; hasil false membatalkan unduhan. */
export function useReportDownload({ form, project }: ReportFormData, asset: ReportAsset | undefined, before?: () => Promise<boolean>) {
  return useMutation({
    mutationFn: async (kind: DownloadKind) => {
      if (before && !(await before())) throw new Error("This part has changes that are not saved yet.");
      const file = await (kind === "pdf" ? getReportPdf : downloadReportDocx)(project.project_id, { assetId: asset?.assets_id });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = reportFileName(form, kind, project.project_name, asset?.asset_name);
      link.click();
      URL.revokeObjectURL(url);
    },
  });
}
