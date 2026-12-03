import { normalizeAssetType, type AssetType } from "@/shared/lib/asset-type";

export { ASSET_TYPES, normalizeAssetType } from "@/shared/lib/asset-type";
export type { AssetType } from "@/shared/lib/asset-type";

export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  web: "Web App",
  api: "API",
  mobile: "Mobile App",
  network: "Network",
};

type AssetIdentity = {
  asset_type: string;
  attributes?: Record<string, unknown> | null;
  domain?: string | null;
  ip_address?: string | null;
};

export function assetTypeLabel(type?: string | null): string {
  const normalized = normalizeAssetType(type);
  return normalized ? ASSET_TYPE_LABEL[normalized] : "Tipe tidak dikenal";
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function assetMobilePlatform(asset: AssetIdentity): string {
  if (normalizeAssetType(asset.asset_type) !== "mobile") return "";
  const platform = text(asset.attributes?.platform).toLowerCase();
  if (platform === "android") return "Android";
  if (platform === "ios") return "iOS";
  const legacy = asset.asset_type.trim().toLowerCase();
  return legacy === "android" ? "Android" : legacy === "ios" ? "iOS" : "";
}

/** Ringkasan alamat mengikuti kategori; mobile memakai identitas aplikasinya. */
export function assetIdentity(asset: AssetIdentity): string {
  const type = normalizeAssetType(asset.asset_type);
  if (type === "mobile") {
    const platform = assetMobilePlatform(asset);
    const pkg = text(asset.attributes?.package);
    const version = text(asset.attributes?.app_version);
    const identity = pkg && platform ? `${pkg} (${platform})` : pkg || platform;
    return [identity, version ? `v${version}` : ""].filter(Boolean).join(" · ") || "-";
  }
  return type === "network"
    ? asset.ip_address || asset.domain || "-"
    : asset.domain || asset.ip_address || "-";
}
