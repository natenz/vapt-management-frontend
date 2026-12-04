import { ASSET_TYPES, normalizeAssetType, type AssetType } from "@/shared/lib/asset-type";
import type { CatalogVulna } from "./types";

export const CATALOG_TYPE_LABEL: Record<AssetType, string> = { web: "Web", api: "API", mobile: "Mobile", network: "Network" };

/** Tipe asset yang berlaku untuk entri, dalam urutan tetap. Kosong berarti semua tipe. */
export function catalogTypes(c: Pick<CatalogVulna, "asset_types">): AssetType[] {
  return ASSET_TYPES.filter((t) => c.asset_types?.includes(t));
}

/**
 * Bisakah entri dipakai untuk asset bertipe ini? Aturannya sama dengan BE: entri tanpa tipe untuk semua asset, dan
 * asset yang tipenya tidak dikenal (atau belum dipilih) tidak disaring.
 */
export function catalogAppliesTo(c: Pick<CatalogVulna, "asset_types">, assetType?: string | null): boolean {
  const kinds = catalogTypes(c);
  const kind = normalizeAssetType(assetType);
  return kinds.length === 0 || !kind || kinds.includes(kind);
}
