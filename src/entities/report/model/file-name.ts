import type { ReportForm } from "@/shared/api/schemas";

const slug = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

/** Nama file Word yang diunduh, mis. `initial-report-portal-customer-20261120.docx`. */
export const reportFileName = (form: ReportForm, project: string, asset?: string) =>
  `${[form.report_type, project, asset ?? "", form.report_date.replaceAll("-", "")].map(slug).filter(Boolean).join("-")}.docx`;
