import { compareBySeverity, type Finding } from "@/entities/finding";
import type { PartStatus, ReportAsset, ReportPart } from "@/entities/report";

export const DETAILS = "details";
/** Teks "Tujuan" di tabel 1.2: disunting bersama project_summary dan tidak punya status sendiri. */
export const OBJECTIVE = "objective";
export const PROJECT_SUMMARY = "project_summary";

export const findingPart = (id: number) => `finding:${id}`;
export const findingIdOf = (part: string) => (part.startsWith("finding:") ? Number(part.slice("finding:".length)) : undefined);

export const PART_STATUS_LABEL: Record<PartStatus, string> = {
  in_progress: "In progress",
  ready_for_review: "Ready for review",
  needs_improvement: "Needs improvement",
  finished: "Finished",
};

/** Bab report sesuai urutan di dokumen. Nomornya sama dengan yang tercetak. */
const CHAPTERS: { title: string; parts: { part: string; name: string; number?: string }[] }[] = [
  {
    title: "Report",
    parts: [
      { part: DETAILS, name: "Report details" },
      { part: "confidentiality", name: "Confidentiality" },
      { part: "statement", name: "Statement" },
    ],
  },
  {
    title: "1 Executive summary",
    parts: [
      { part: "introduction", number: "1.1", name: "Introduction" },
      { part: PROJECT_SUMMARY, number: "1.2", name: "Project summary" },
      { part: "method_summary", number: "1.3", name: "Testing method" },
      { part: "findings_summary", number: "1.4", name: "Findings summary" },
    ],
  },
  {
    title: "2 Work method",
    parts: [
      { part: "planning", number: "2.1", name: "Planning & preparation" },
      { part: "reconnaissance", number: "2.2", name: "Reconnaissance" },
      { part: "scanning", number: "2.3", name: "Scanning & enumeration" },
      { part: "assessment", number: "2.4", name: "Vulnerability assessment" },
      { part: "exploitation", number: "2.5", name: "Exploitation" },
      { part: "reporting", number: "2.6", name: "Reporting" },
    ],
  },
];
export const FINDINGS_CHAPTER = "3 Findings";

export type OutlineItem = {
  part: string;
  name: string;
  number?: string;
  status: PartStatus;
  finding?: Finding;
  /** Temuan yang sudah ditutup dan tidak ikut dicetak. */
  excluded?: boolean;
};
/** "1.1 Introduction", atau kode dan judul temuannya. */
export const partLabel = ({ number, name, finding }: OutlineItem) => [number ?? finding?.finding_code, name].filter(Boolean).join(" ");
export type OutlineChapter = { title: string; items: OutlineItem[] };

export const isClosed = (f: Pick<Finding, "status">) => f.status !== "open";

type OutlineInput = {
  parts: ReportPart[];
  findings: Finding[];
  assets: ReportAsset[];
  /** Report satu asset; kosong = seluruh proyek. */
  assetId?: number;
  includeClosed: boolean;
};

/** Daftar isi editor: bab tetap dari template, lalu temuan urut asset seperti di dokumen, yang terparah dulu. */
export function buildOutline({ parts, findings, assets, assetId, includeClosed }: OutlineInput): OutlineChapter[] {
  const statuses = new Map(parts.map((p) => [p.part, p.status]));
  const statusOf = (part: string) => statuses.get(part) ?? "in_progress";
  const place = (f: Finding) => assets.findIndex((a) => a.assets_id === f.asset_id);
  const items = findings
    .filter((f) => assetId === undefined || f.asset_id === assetId)
    .sort((a, b) => place(a) - place(b) || compareBySeverity(a, b))
    .map((f): OutlineItem => ({
      part: findingPart(f.vulna_id),
      name: f.custom_title,
      status: statusOf(findingPart(f.vulna_id)),
      finding: f,
      excluded: !includeClosed && isClosed(f),
    }));
  return [
    ...CHAPTERS.map((c) => ({ title: c.title, items: c.parts.map((p): OutlineItem => ({ ...p, status: statusOf(p.part) })) })),
    { title: FINDINGS_CHAPTER, items },
  ];
}

/** Yang dihitung hanya bagian yang ikut dicetak. */
export function progressOf(items: OutlineItem[]) {
  const counted = items.filter((i) => !i.excluded);
  return { finished: counted.filter((i) => i.status === "finished").length, total: counted.length };
}

export function searchOutline(chapters: OutlineChapter[], text: string): OutlineChapter[] {
  const needle = text.trim().toLocaleLowerCase();
  if (!needle) return chapters;
  return chapters
    .map((c) => ({ ...c, items: c.items.filter((i) => [i.number, i.name, i.finding?.finding_code].some((t) => t?.toLocaleLowerCase().includes(needle))) }))
    .filter((c) => c.items.length > 0);
}
