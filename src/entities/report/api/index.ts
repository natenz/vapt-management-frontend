import { z } from "zod";
import { apiBlobRequest, apiRequest } from "@/shared/api";
import { reportFormSchema, reportPartSchema, type PartStatus, type ReportForm } from "@/shared/api/schemas";

/** Isian form report sebuah proyek (tersimpan, atau bawaan dari data proyek) dan daftar asset-nya. */
export const getReportForm = async (projectId: number) =>
  (await apiRequest(`/projects/${projectId}/report-form`, { method: "GET" }, reportFormSchema)).data;

/** Ditolak (409) kalau form sudah disimpan orang lain sejak `form.revision` dibaca. */
export const saveReportForm = async (projectId: number, form: ReportForm) =>
  (await apiRequest(`/projects/${projectId}/report-form`, { method: "PUT", body: form }, reportFormSchema)).data;

/** Semua bagian report dengan teks dan statusnya, termasuk status tiap temuan. */
export const listReportParts = async (projectId: number) =>
  (await apiRequest(`/projects/${projectId}/report-parts`, { method: "GET" }, z.array(reportPartSchema))).data;

const savePart = async (projectId: number, part: string, body: object) =>
  (await apiRequest(`/projects/${projectId}/report-parts/${part}`, { method: "PUT", body }, reportPartSchema)).data;

/** Ditolak (409) kalau teksnya sudah diubah orang lain sejak `revision` dibaca. */
export const saveReportText = (projectId: number, part: string, text: string, revision: number) =>
  savePart(projectId, part, { text, revision });

export const saveReportStatus = (projectId: number, part: string, status: PartStatus) => savePart(projectId, part, { status });

/** Tanpa assetId = seluruh proyek; tanpa part = seluruh report. */
type ReportFileQuery = { assetId?: number; part?: string; signal?: AbortSignal };

/** Menjawab 503 bila konverter PDF di server tidak tersedia. */
export const getReportPdf = (projectId: number, { assetId, part, signal }: ReportFileQuery = {}) =>
  apiBlobRequest(`/projects/${projectId}/report.pdf`, {
    query: { asset_id: assetId, part },
    signal,
    accept: "application/pdf",
    errorMessage: "The report preview could not be created.",
  });

export const downloadReportDocx = (projectId: number, { assetId, part, signal }: ReportFileQuery = {}) =>
  apiBlobRequest(`/projects/${projectId}/report.docx`, {
    query: { asset_id: assetId, part },
    signal,
    accept: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    errorMessage: "The Word report could not be created.",
  });
