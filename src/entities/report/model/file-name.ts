import type { ReportForm } from "@/shared/api/schemas";

const slug = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

/** Nama file yang diunduh, mis. `initial-report-portal-customer-20261120.docx`. */
export const reportFileName = (form: Pick<ReportForm, "report_type" | "report_date">, extension: "docx" | "pdf", project: string, asset?: string) =>
  `${[form.report_type, project, asset ?? "", form.report_date.replaceAll("-", "")].map(slug).filter(Boolean).join("-")}.${extension}`;
