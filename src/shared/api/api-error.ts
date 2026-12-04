import { projectStatusLabel } from "@/shared/lib/status-label";

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status = 0, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "An unknown error occurred";
}

// Nama field BE (snake_case, persis seperti di tag json DTO) -> label yang dipahami user.
const FIELD_LABEL: Record<string, string> = {
  asset_name: "Asset name",
  asset_type: "Asset type",
  ip_address: "IP address",
  domain: "Domain",
  mandays: "Mandays",
  allocated_mandays: "Mandays",
  start_date: "Start date",
  end_date: "End date",
  project_name: "Project name",
  client_name: "Client name",
  custom_title: "Finding title",
  severity: "Severity",
  cvss_score: "CVSS score",
  cve_id: "CVE ID",
  cvss_source: "CVSS source",
  asset_id: "Asset",
  pentester_id: "Pentester",
};

/** rule = "failed on 'ip'" / "'required'" / "'gte=0'" / "'max=255'" -> kalimat untuk user. */
function describeField(field: string, rule: string): string {
  const label = FIELD_LABEL[field] ?? field.replace(/_/g, " ");
  const tag = /'([^']+)'/.exec(rule)?.[1] ?? rule;
  const [name, param] = tag.split("=");
  switch (name) {
    case "required": return `${label} is required.`;
    case "ip": return `${label} is not a valid IP (example: 192.168.1.1).`;
    case "gt": return `${label} must be greater than ${param}.`;
    case "gte": return `${label} cannot be less than ${param}.`;
    case "lte": return `${label} cannot be more than ${param}.`;
    case "min": return `${label} must be at least ${param}.`;
    case "max": return `${label} can be at most ${param} characters.`;
    case "oneof": return `${label} must be one of: ${(param ?? "").split(" ").join(", ")}.`;
    default: return `${label} is invalid.`;
  }
}

/**
 * Menerjemahkan pesan error teknis backend (Go/Gin/SQL/Validator) menjadi
 * kalimat Bahasa Indonesia yang jelas, kontekstual, dan mudah dipahami pengguna.
 */
export function humanizeErrorMessage(rawMessage: string, rawErrors?: unknown): string {
  const msg = rawMessage.trim();

  // 1. Validasi form BE: {"errors": {"ip_address": "failed on 'ip'"}}. Satu kalimat per field yang salah.
  if (/^invalid (request body|query)/i.test(msg)) {
    const lines =
      rawErrors && typeof rawErrors === "object"
        ? Object.entries(rawErrors).map(([field, rule]) => describeField(field, String(rule)))
        : [];
    return lines.length > 0 ? lines.join(" ") : "Some fields are missing or not in the right format yet. Please check them.";
  }

  // 2. Pemetaan pesan error bisnis spesifik dari backend (apperror)
  const translations: Record<string, string> = {
    "project template must have at least one asset": "The project needs at least 1 asset before it is handed to the PM.",
    "project template must have at least one resource": "The project needs at least 1 team member before it is handed to the PM.",
    "project must have at least one asset before pentest": "Add at least 1 asset before the project enters Assessment.",
    "asset does not belong to this project": "The selected asset does not belong to this project.",
    "pentester not found": "The selected pentester was not found.",
    "pentester_id must be a user with role pentester": "The selected user must have the Pentester role.",
    "pentester is not assigned as a resource of this project": "This pentester is not a member of the project team yet.",
    "mandays dates must be within the project date range": "Testing dates must be within the project dates.",
    "end_date must be on or after start_date": "The end date cannot be before the start date.",
    "allocated mandays exceed the asset's mandays": "Allocated mandays are more than the asset's mandays.",
    "asset mandays cannot be lower than mandays already allocated": "Asset mandays cannot be less than the mandays already allocated to pentesters.",
    "invalid username/email or password": "Wrong username, email, or password.",
    "old password is incorrect": "The current password is wrong.",
    "username or email already used": "That username or email is already used.",
    "you cannot delete your own account": "You cannot delete your own account.",
    "user not found": "User not found.",
    "role not found": "The selected role was not found.",
    "user is referenced by projects, mandays, findings or evidence and cannot be deleted": "The user is still linked to projects, schedules, findings, or evidence and cannot be deleted.",
    "only the tech lead can reassign the pm": "Only the Tech Lead can change the Project Manager.",
    "only the tech lead can submit the project template to the pm": "Only the Tech Lead can hand the project to the Project Manager.",
    "only the tech lead or super admin can delete projects": "Only the Tech Lead or Super Admin can delete projects.",
    "only the tech lead or the project's pm can manage this project": "Only the Tech Lead or the project's PM can manage this project.",
    "only pentesters can record findings": "Only pentesters can record findings.",
    "only pentesters can upload evidence": "Only pentesters can upload evidence.",
    "only pentesters can verify remediation": "Only pentesters can verify remediation.",
    "custom_title is required when catalog_vulna_id is not set": "Enter a finding title if you do not pick one from the vulnerability catalog.",
    "severity is required when catalog_vulna_id is not set": "Choose a severity if you do not pick from the catalog.",
    "finding not found": "Finding not found.",
    "evidence not found": "Evidence file not found.",
    "project not found": "Project not found.",
    "resource not found": "Team member not found.",
    "you cannot edit this finding": "You cannot edit this finding.",
    "you cannot delete this finding": "You cannot delete this finding.",
    "you cannot delete this evidence": "You cannot delete this evidence.",
    "unauthorized": "Your session has expired. Please sign in again.",
    "forbidden": "You do not have access to this action.",
  };

  const lookup = translations[msg.toLowerCase()];
  if (lookup) {
    return lookup;
  }

  // 3. Pola dinamis regex
  const unassignedAssetMatch = msg.match(/^asset ['"]([^'"]+)['"] has no pentester assigned in the timeline$/i);
  if (unassignedAssetMatch) {
    return `Asset "${unassignedAssetMatch[1]}" has no pentester assigned in the schedule yet.`;
  }

  const statusChangeMatch = msg.match(/^cannot change status from (.+) to (.+)$/i);
  if (statusChangeMatch) {
    return `The project status cannot jump from ${projectStatusLabel(statusChangeMatch[1]!)} straight to ${projectStatusLabel(statusChangeMatch[2]!)}.`;
  }

  const statusActionMatch = msg.match(/^action not allowed while project status is (.+)$/i);
  if (statusActionMatch) {
    return `This action is not possible while the project is in stage ${projectStatusLabel(statusActionMatch[1]!)}.`;
  }

  return msg;
}

/**
 * Rincian `ApiError.details` sebagai baris yang bisa dibaca: pesan validasi
 * backend ("scoring: Required") atau issue Zod saat respons tidak sesuai
 * kontrak ("data.logs.2.logProjectStatus: Invalid input"). Kosong bila tidak ada.
 */
export function getErrorDetails(error: unknown): string[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return [];
  return error.details
    .map((item: unknown) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const { path, field, message } = item as {
          path?: unknown;
          field?: unknown;
          message?: unknown;
        };
        const where = Array.isArray(path) ? path.join(".") : (field ?? path);
        if (typeof message === "string") return where ? `${String(where)}: ${message}` : message;
      }
      return null;
    })
    .filter((line): line is string => Boolean(line));
}
