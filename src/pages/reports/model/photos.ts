import type { Evidence, Finding } from "@/entities/finding";
import { findingPhotos, type FindingDraft } from "./sessions";

/** Foto sesuai urutan yang disunting; yang sudah dihapus dilewati, yang baru ditambah orang lain ditaruh di akhir. */
export function orderedPhotos(photos: FindingDraft["photos"], finding: Finding): { evidence: Evidence; caption: string }[] {
  const saved = new Map(findingPhotos(finding).map((e) => [e.evidence_id, e]));
  const listed = photos.flatMap((p) => {
    const evidence = saved.get(p.evidence_id);
    saved.delete(p.evidence_id);
    return evidence ? [{ evidence, caption: p.caption }] : [];
  });
  return [...listed, ...[...saved.values()].map((evidence) => ({ evidence, caption: evidence.caption ?? "" }))];
}
