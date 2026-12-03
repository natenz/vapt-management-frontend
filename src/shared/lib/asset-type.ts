export const ASSET_TYPES = ["web", "api", "mobile", "network"] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

const aliases: Record<string, AssetType> = {
  web: "web",
  "web app": "web",
  "web application": "web",
  website: "web",
  api: "api",
  "rest api": "api",
  mobile: "mobile",
  "mobile app": "mobile",
  "mobile application": "mobile",
  android: "mobile",
  ios: "mobile",
  network: "network",
  infra: "network",
  infrastructure: "network",
  "network/infra": "network",
};

/** Tipe lama tetap dibaca; nilai tidak dikenal tidak ditebak sebagai web. */
export function normalizeAssetType(type?: string | null): AssetType | undefined {
  const key = type?.trim().toLowerCase() ?? "";
  return Object.hasOwn(aliases, key) ? aliases[key] : undefined;
}
