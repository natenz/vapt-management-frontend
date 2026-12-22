import { z } from "zod";
import { apiBlobRequest, apiRequest } from "@/shared/api";
import { reportFormSchema, type ReportForm } from "@/shared/api/schemas";

/** Isian form report sebuah proyek (tersimpan, atau bawaan dari data proyek) dan daftar asset-nya. */
export const getReportForm = async (projectId: number) =>
  (await apiRequest(`/projects/${projectId}/report-form`, { method: "GET" }, reportFormSchema)).data;

/** File report selalu dibuat dari isian yang tersimpan, jadi simpan dulu sebelum mengambil PDF atau Word. */
export const saveReportForm = async (projectId: number, form: ReportForm) => {
  await apiRequest(`/projects/${projectId}/report-form`, { method: "PUT", body: form }, z.unknown());
};

/** Tanpa assetId = seluruh proyek. Menjawab 503 bila konverter PDF di server tidak tersedia. */
export const getReportPdf = (projectId: number, assetId?: number) =>
  apiBlobRequest(`/projects/${projectId}/report.pdf`, {
    query: { asset_id: assetId },
    accept: "application/pdf",
    errorMessage: "The report preview could not be created.",
  });

export const downloadReportDocx = (projectId: number, assetId?: number) =>
  apiBlobRequest(`/projects/${projectId}/report.docx`, {
    query: { asset_id: assetId },
    accept: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    errorMessage: "The Word report could not be created.",
  });
