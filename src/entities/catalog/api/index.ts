import { z } from "zod";
import { apiRequest } from "@/shared/api";
import { nvdResultSchema, nvdStatusSchema } from "@/shared/api/schemas";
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

export const reviewCatalog = async (id: number, status: "approved" | "rejected") =>
  (await apiRequest(`/catalog-vulnas/${id}/review`, { method: "PATCH", body: { status } }, catalogSchema)).data;

export const getNvdStatus = async () => (await apiRequest("/nvd/status", { method: "GET" }, nvdStatusSchema)).data;

export const lookupCve = async (cveId: string) =>
  (await apiRequest(`/nvd/cves/${encodeURIComponent(cveId)}`, { method: "GET" }, nvdResultSchema)).data;
