import { z } from "zod";
import { apiRequest } from "@/shared/api";
import {
  catalogImportSchema,
  cveSchema,
  cveGuidanceSchema,
  cweDetailSchema,
  cweItemSchema,
  cweResultSchema,
  cweStatusSchema,
  cweSyncSchema,
  nvdResultSchema,
  nvdStatusSchema,
} from "@/shared/api/schemas";
import { catalogSchema, type CatalogInput, type CatalogStatus, type CatalogVulna } from "../model/types";

/** BE membatasi 100 entri per halaman, jadi semua halaman diambil: daftar pilihan tidak boleh terpotong diam-diam. */
export const listCatalog = async (q: { search?: string; severity?: string; status?: CatalogStatus | "all" } = {}) => {
  const all: CatalogVulna[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await apiRequest("/catalog-vulnas", { method: "GET", query: { ...q, limit: 100, page } }, z.array(catalogSchema));
    all.push(...data);
    if (data.length === 0 || !meta || all.length >= meta.total) return all;
  }
};

export const createCatalog = async (body: CatalogInput) =>
  (await apiRequest("/catalog-vulnas", { method: "POST", body }, catalogSchema)).data;

/** BE mengganti seluruh isi entri: kirim semua isian, termasuk yang tidak diubah. Status ACC tidak ikut berubah. */
export const updateCatalog = async (id: number, body: CatalogInput) =>
  (await apiRequest(`/catalog-vulnas/${id}`, { method: "PUT", body }, catalogSchema)).data;

/** Temuan yang memakainya tetap utuh; hanya kaitan category-nya yang lepas. */
export const deleteCatalog = async (id: number) =>
  (await apiRequest(`/catalog-vulnas/${id}`, { method: "DELETE" }, z.unknown())).data;

export const reviewCatalog = async (id: number, status: "approved" | "rejected") =>
  (await apiRequest(`/catalog-vulnas/${id}/review`, { method: "PATCH", body: { status } }, catalogSchema)).data;

export const getNvdStatus = async () => (await apiRequest("/nvd/status", { method: "GET" }, nvdStatusSchema)).data;

/** `dryRun` hanya menilai berkas; tanpa itu baris yang baru disimpan sebagai entri disetujui. */
export const importCatalog = async (file: File, dryRun: boolean) => {
  const body = new FormData();
  body.append("file", file);
  return (await apiRequest("/catalog-vulnas/import", { method: "POST", body, query: { dry_run: dryRun ? 1 : undefined } }, catalogImportSchema)).data;
};

export const getCweStatus = async () => (await apiRequest("/cwe/status", { method: "GET" }, cweStatusSchema)).data;

export const lookupCwe = async (cweId: string) =>
  (await apiRequest(`/cwe/weaknesses/${encodeURIComponent(cweId)}`, { method: "GET" }, cweResultSchema)).data;

export const lookupCve = async (cveId: string) =>
  (await apiRequest(`/nvd/cves/${encodeURIComponent(cveId)}`, { method: "GET" }, nvdResultSchema)).data;

/** Pustaka CWE (tanpa teks panjang). Kosong sebelum disinkronkan pertama kali. */
export const listCwes = async () => (await apiRequest("/cwes", { method: "GET" }, z.array(cweItemSchema))).data;

export const getCwe = async (id: number) => (await apiRequest(`/cwes/${id}`, { method: "GET" }, cweDetailSchema)).data;

export const getCweSync = async () => (await apiRequest("/cwe-sync", { method: "GET" }, cweSyncSchema)).data;

/** Unduhan berjalan di server; pantau lewat getCweSync. */
export const startCweSync = async () => (await apiRequest("/cwe-sync", { method: "POST" }, cweSyncSchema)).data;

export const getCveGuidance = async (id: number) => (await apiRequest(`/cves/${id}/guidance`, { method: "GET" }, cveGuidanceSchema)).data;

export const listCves = async () => (await apiRequest("/cves", { method: "GET" }, z.array(cveSchema))).data;

/** `cwes` yang dikirim menggantikan CWE dari NVD; tanpa `asset_types` CVE berlaku untuk semua tipe. */
export const addCve = async (body: { cve_id: string; cwes?: number[]; asset_types?: string[] }) =>
  (await apiRequest("/cves", { method: "POST", body }, cveSchema)).data;

export const deleteCve = async (id: number) => (await apiRequest(`/cves/${id}`, { method: "DELETE" }, z.unknown())).data;
