/** Aturan foto evidence yang sama untuk form Add finding dan tab Evidence temuan yang sudah disimpan. */
export const MAX_EVIDENCE_PHOTOS = 5;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
export const EVIDENCE_MIME_TYPES = ["image/png", "image/jpeg"];

export type EvidenceFileProblem = { code: "too_many" } | { code: "invalid"; name: string };

/** `existing` = foto yang sudah ada atau sudah dipilih. Mengembalikan masalah pertama, atau null bila semuanya boleh. */
export function checkEvidenceFiles(existing: number, selected: File[]): EvidenceFileProblem | null {
  if (existing + selected.length > MAX_EVIDENCE_PHOTOS) return { code: "too_many" };
  const bad = selected.find((file) => !EVIDENCE_MIME_TYPES.includes(file.type) || file.size > MAX_EVIDENCE_BYTES);
  return bad ? { code: "invalid", name: bad.name } : null;
}
