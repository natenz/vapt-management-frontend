import type { Finding } from "./types";
import { APPLICATION_TEXT_FIELDS, findingKind, OWASP_MOBILE_2024 } from "./application-finding";
import { NETWORK_TEXT_FIELDS } from "./network-finding";
import { owaspLabel } from "./owasp";

export interface FindingRow {
  key: string;
  label: string;
  value?: string | null;
}

const row = (key: string, label: string, value?: string | null): FindingRow => ({ key, label, value });

/** Field satu temuan menurut tipe assetnya; kosong bila tidak ada yang khas untuk ditampilkan. */
export function findingRows(f: Finding, assetType?: string | null): FindingRow[] {
  const kind = findingKind(assetType ?? f.asset?.asset_type);

  if (kind === "network" || (kind === "other" && (f.device_name || f.test_scenario))) {
    return [
      row("device_name", "Device Name", f.device_name || f.asset?.asset_name),
      row("ip_address", "IP", f.ip_address || f.asset?.ip_address),
      ...NETWORK_TEXT_FIELDS.map(([key, label]) => row(key, label, f[key])),
      row("cwe", "CWE", f.cwe),
    ];
  }

  // Temuan lama pada asset tanpa tipe jelas: cukup endpoint dan field teks yang terisi.
  if (kind === "other" && !f.app_name && !f.object_source) {
    return [
      row("endpoint", "Endpoint", f.endpoint),
      ...APPLICATION_TEXT_FIELDS.map(([key, label]) => row(key, label, f[key])).filter((r) => r.value),
    ];
  }

  const mobile = kind === "mobile" || (kind === "other" && Boolean(f.object_source));
  const category = OWASP_MOBILE_2024.find(([code]) => code === f.owasp_mobile_2024);
  return [
    row("app_name", "APP Name", f.app_name || f.asset?.asset_name),
    ...(mobile
      ? [row("object_source", "Object Source", f.object_source), row("tools", "Tools", f.tools)]
      : [row("ip_domain", "IP/DOMAIN", f.ip_domain || f.asset?.domain || f.asset?.ip_address)]),
    row("endpoint", "Endpoint", f.endpoint),
    row("platform", "Platform", f.platform),
    ...APPLICATION_TEXT_FIELDS.map(([key, label]) => row(key, label, f[key])),
    row("cwe", "CWE", f.cwe),
    ...(mobile
      ? [row("owasp", "OWASP Mobile Top 10 2024", category ? category.join(": ") : f.owasp_mobile_2024)]
      : f.owasp_category ? [row("owasp", "OWASP Top 10", owaspLabel(f.owasp_category))] : []),
  ];
}
