import { z } from "zod";
import {
  arrangeEvidence,
  getFinding,
  toFindingCvssUpdate,
  updateFinding,
  type Finding,
  type FindingInput,
} from "@/entities/finding";
import {
  getReportForm,
  listReportParts,
  REPORT_TYPES,
  saveReportForm,
  saveReportText,
  type ReportForm,
  type ReportFormData,
  type ReportPart,
} from "@/entities/report";
import { ApiError } from "@/shared/api";
import { findingCveIds, findingFormSchema, findingFormValues, type FindingFormValues } from "@/features/edit-finding";
import { Autosave, sameText, type Snapshot } from "./autosave";

/* ---------- Report details ---------- */

export type DetailsDraft = Omit<ReportForm, "revision">;

const name = z.string().max(150, "A name can be at most 150 characters");
const version = z.string().max(20, "Version can be at most 20 characters");
const detailsSchema = z.object({
  report_type: z.enum(REPORT_TYPES),
  version: version.trim().min(1, "Version is required"),
  report_date: z.string().min(1, "Report date is required"),
  writer_name: name,
  consultants: z.array(name),
  pm_name: name,
  history: z.array(z.object({
    date: z.string().min(1, "Date is required"),
    version,
    description: z.string().max(320, "Description can be at most 320 characters"),
  })),
});

/** Galat per isian; kuncinya jalur isian, mis. "version" atau "history.0.date". */
export function detailsErrors(draft: DetailsDraft): Record<string, string> {
  const result = detailsSchema.safeParse(draft);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join("."), issue.message]).reverse());
}

/**
 * Baris riwayat terakhir adalah dokumen yang sedang ditulis: selama isinya masih sama dengan sampul, ia ikut berubah
 * saat jenis, versi, atau tanggal di sampul diganti.
 */
export function changeCover(draft: DetailsDraft, patch: Partial<Pick<DetailsDraft, "report_type" | "version" | "report_date">>): Partial<DetailsDraft> {
  const last = draft.history.at(-1);
  if (!last) return patch;
  const row = { ...last };
  if (patch.version !== undefined && last.version === draft.version) row.version = patch.version;
  if (patch.report_date !== undefined && last.date === draft.report_date) row.date = patch.report_date;
  if (patch.report_type !== undefined) row.description = last.description.replace(draft.report_type, patch.report_type);
  return { ...patch, history: [...draft.history.slice(0, -1), row] };
}

const detailsSnapshot = ({ form: { revision, ...values } }: ReportFormData): Snapshot<DetailsDraft, number> => ({ values, version: revision });

export function detailsSession(data: ReportFormData, onSaved: (data: ReportFormData) => void) {
  const id = data.project.project_id;
  return new Autosave<DetailsDraft, number>({
    initial: detailsSnapshot(data),
    load: async () => detailsSnapshot(await getReportForm(id)),
    save: async ({ values, version: revision }) => {
      const saved = await saveReportForm(id, { ...values, revision });
      onSaved(saved);
      return detailsSnapshot(saved);
    },
    newer: (a, b) => a > b,
    validate: (draft) => Object.values(detailsErrors(draft))[0],
  });
}

/* ---------- Teks template ---------- */

/** Kuncinya nama bagian: satu teks, atau dua untuk 1.2 (teks pembuka dan tujuan). */
export type TextDraft = Record<string, string>;
type Revisions = Record<string, number>;

export const MAX_TEXT = 20_000;

export function textSnapshot(parts: ReportPart[], keys: string[]): Snapshot<TextDraft, Revisions> {
  const chosen = keys.map((key) => parts.find((p) => p.part === key)).filter((p) => p !== undefined);
  return {
    values: Object.fromEntries(chosen.map((p) => [p.part, p.text ?? ""])),
    version: Object.fromEntries(chosen.map((p) => [p.part, p.revision])),
  };
}

export function textSession(projectId: number, parts: ReportPart[], keys: string[], onSaved: (part: ReportPart) => void) {
  return new Autosave<TextDraft, Revisions>({
    initial: textSnapshot(parts, keys),
    load: async () => textSnapshot(await listReportParts(projectId), keys),
    save: async ({ changes, base, version }) => {
      const saved = { values: { ...base }, version: { ...version } };
      for (const [key, text] of Object.entries(changes)) {
        const part = await saveReportText(projectId, key, text!, version[key]!);
        saved.values[key] = part.text ?? "";
        saved.version[key] = part.revision;
        onSaved(part);
      }
      return saved;
    },
    newer: (a, b) => Object.keys(a).some((key) => a[key]! > (b[key] ?? 0)),
    validate: (draft) => (Object.values(draft).some((text) => text.length > MAX_TEXT) ? `The text can be at most ${MAX_TEXT.toLocaleString("en-GB")} characters` : undefined),
  });
}

/* ---------- Temuan ---------- */

export type FindingDraft = FindingFormValues & {
  cve_ids: string[];
  /** Foto tersimpan sesuai urutan di report, dengan keterangannya. */
  photos: { evidence_id: number; caption: string }[];
};

export const findingPhotos = (f: Finding) => (f.evidences ?? []).filter((e) => e.s3_bucket === "local");

export const findingSnapshot = (f: Finding): Snapshot<FindingDraft, string> => ({
  values: {
    ...findingFormValues(f, f.asset ?? undefined),
    cve_ids: findingCveIds(f),
    photos: findingPhotos(f).map((e) => ({ evidence_id: e.evidence_id, caption: e.caption ?? "" })),
  },
  version: f.updated_at ?? "",
});

/** Isi permintaan ubah temuan: hanya isian yang berubah, dalam bentuk yang diterima server. */
export function findingChanges(changes: Partial<FindingDraft>, values: FindingDraft, base: FindingDraft): Partial<FindingInput> {
  const clean = { ...values, ...findingFormSchema.parse(values) };
  const body: Partial<FindingInput> = {};
  for (const key of Object.keys(changes) as (keyof FindingDraft)[]) {
    switch (key) {
      case "photos":
        break;
      case "cvss_vector":
      case "cvss_base_score":
        Object.assign(body, toFindingCvssUpdate(clean, base));
        break;
      case "catalog_vulna_id":
        if (clean.catalog_vulna_id) body.catalog_vulna_id = Number(clean.catalog_vulna_id);
        break;
      case "status_note":
        // Catatan hanya milik status "Closed with note".
        if (clean.status === "closed_with_note") body.status_note = clean.status_note;
        break;
      default:
        Object.assign(body, { [key]: clean[key] });
    }
  }
  return body;
}

function findingProblem(draft: FindingDraft, hadCode: boolean) {
  if (hadCode && !draft.finding_code.trim()) return "Finding code is required";
  const result = findingFormSchema.safeParse(draft);
  if (!result.success) return result.error.issues[0]!.message;
  return draft.photos.some((p) => p.caption.length > MAX_CAPTION) ? `A caption can be at most ${MAX_CAPTION} characters` : undefined;
}
export const MAX_CAPTION = 255;

type Photos = FindingDraft["photos"];

/**
 * Keterangan yang tidak disentuh mengikuti orang lain, foto yang ia hapus hilang, dan foto barunya ditaruh di akhir.
 * Urutan sendiri dipakai kalau memang diubah. Keterangan yang sama-sama diubah harus dipilih.
 */
export function combinePhotos(base: Photos, mine: Photos, theirs: Photos): Photos | undefined {
  const before = new Map(base.map((p) => [p.evidence_id, p.caption]));
  const own = new Map(mine.filter((p) => p.caption !== before.get(p.evidence_id)).map((p) => [p.evidence_id, p.caption]));
  const clash = theirs.some((p) => own.has(p.evidence_id) && !sameText(p.caption, before.get(p.evidence_id) ?? "") && !sameText(p.caption, own.get(p.evidence_id)));
  if (clash) return undefined;
  const ids = (photos: Photos) => photos.map((p) => p.evidence_id);
  const moved = ids(mine).join() !== ids(base).filter((id) => ids(mine).includes(id)).join();
  const left = new Map(theirs.map((p) => [p.evidence_id, { ...p, caption: own.get(p.evidence_id) ?? p.caption }]));
  const order = moved ? [...ids(mine).filter((id) => left.has(id)), ...ids(theirs).filter((id) => !ids(mine).includes(id))] : ids(theirs);
  return order.map((id) => left.get(id)!);
}

/** Alamat foto tidak memeriksa versi, jadi foto yang baru diubah orang lain diperiksa di sini. */
async function arrangePhotos(id: number, photos: Photos, stored: Photos) {
  const changed = () => new ApiError("Someone else changed the screenshots in the meantime.", 409);
  if (!sameText(findingSnapshot(await getFinding(id)).values.photos, stored)) throw changed();
  try {
    await arrangeEvidence(id, photos);
  } catch (error) {
    throw error instanceof ApiError && error.status === 404 ? changed() : error;
  }
}

export function findingSession(finding: Finding, onSaved: (finding: Finding) => void) {
  const id = finding.vulna_id;
  const read = async () => {
    const fresh = await getFinding(id);
    onSaved(fresh);
    return findingSnapshot(fresh);
  };
  return new Autosave<FindingDraft, string>({
    initial: findingSnapshot(finding),
    load: read,
    save: async ({ changes, values, base, stored, version: updated_at }) => {
      const body = findingChanges(changes, values, base);
      let saved = Object.keys(body).length > 0 ? await updateFinding(id, { ...body, updated_at }) : undefined;
      if (changes.photos) {
        await arrangePhotos(id, values.photos, stored.photos);
        saved = undefined;
      }
      if (!saved) return read();
      onSaved(saved);
      return findingSnapshot(saved);
    },
    newer: (a, b) => Date.parse(a) > Date.parse(b),
    combine: (key, base, mine, theirs) =>
      key === "photos" ? (combinePhotos(base as Photos, mine as Photos, theirs as Photos) as typeof mine | undefined) : undefined,
    validate: (draft) => findingProblem(draft, Boolean(finding.finding_code)),
  });
}
