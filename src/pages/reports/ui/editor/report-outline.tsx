import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SEVERITY_META, SEVERITY_SOLID } from "@/entities/finding";
import { assetTypeLabel } from "@/entities/project";
import type { ReportAsset } from "@/entities/report";
import { cn } from "@/shared/lib/cn";
import { plural } from "@/shared/lib/plural";
import { toSeverityKey } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Field, SearchInput } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { FINDINGS_CHAPTER, progressOf, searchOutline, type OutlineChapter, type OutlineItem } from "../../model/parts";
import { PartStatusIcon } from "./part-status";

type Props = {
  chapters: OutlineChapter[];
  assets: ReportAsset[];
  assetId?: number;
  onAsset: (id: number | undefined) => void;
  selected: string;
  onSelect: (part: string) => void;
  /** Kenapa daftar temuannya tidak tampil. */
  findingsError?: string;
  /** Jumlah komentar terbuka per bagian. */
  openComments: ReadonlyMap<string, number>;
  /** Yang boleh diedit, kalau tidak semuanya. */
  editable?: (item: OutlineItem) => boolean;
  /** Tidak ada = tidak boleh menambah temuan. */
  onAddFinding?: () => void;
};

/** Metode kerja jarang diubah, jadi dilipat dulu. */
const FOLDED = ["2 Work method"];

export function ReportOutline({ chapters, assets, assetId, onAsset, selected, onSelect, findingsError, openComments, editable, onAddFinding }: Props) {
  const [search, setSearch] = useState("");
  const [folded, setFolded] = useState<string[]>(() => FOLDED.filter((title) => !chapters.find((c) => c.title === title)?.items.some((i) => i.part === selected)));
  const { finished, total } = progressOf(chapters.flatMap((c) => c.items));
  const shown = searchOutline(chapters, search);
  const searching = search.trim() !== "";
  // Bagian yang dibuka lewat alamat bisa ada di bawah daftar. Hanya daftarnya yang digulir, sesudah tinggi kolomnya pasti.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const row = list.current?.querySelector("[aria-current]")?.getBoundingClientRect();
      if (!list.current || !row) return;
      const view = list.current.getBoundingClientRect();
      if (row.bottom > view.bottom) list.current.scrollTop += row.bottom - view.bottom + 12;
      else if (row.top < view.top) list.current.scrollTop -= view.top - row.top + 12;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  const toggle = (title: string) => setFolded((now) => (now.includes(title) ? now.filter((t) => t !== title) : [...now, title]));

  return (
    <nav aria-label="Report contents" className="flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border p-3">
        <Field label="Report for" className="gap-1">
          {(f) => (
            <Select value={assetId === undefined ? "all" : String(assetId)} onValueChange={(id) => onAsset(id === "all" ? undefined : Number(id))}>
              <SelectTrigger id={f.id} className="h-8 text-body-sm [&>span]:truncate"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value="all">Whole project</SelectItem>
                {assets.map((a) => <SelectItem key={a.assets_id} value={String(a.assets_id)}>{a.asset_name} ({assetTypeLabel(a.asset_type)})</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </Field>
        <SearchInput aria-label="Search parts and findings" placeholder="Search parts and findings" className="h-8 text-body-sm" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="flex flex-col gap-1.5">
          <p className="text-caption text-ink-secondary tabular-nums">{finished} of {total} parts finished</p>
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
            <div className="h-full bg-success transition-[width] duration-200" style={{ width: `${total ? (100 * finished) / total : 0}%` }} />
          </div>
        </div>
      </div>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-3">
        {shown.map(({ title, items }) => {
          const open = searching || !folded.includes(title);
          const count = progressOf(items);
          // Yang ada di dalam bab terlipat tetap kelihatan dari judul babnya.
          const current = !open && items.some((i) => i.part === selected);
          return (
            <section key={title} aria-label={title} className="pt-2">
              {/* Ukuran hurufnya di sini: `cn` menganggap text-caption dan warna teks saling menimpa. */}
              <h3 className="text-caption font-medium">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-current={current ? "true" : undefined}
                  disabled={searching}
                  onClick={() => toggle(title)}
                  className={cn("flex w-full items-center gap-1.5 rounded-sm px-1.5 py-1 text-left focus-ring", current ? "bg-brand-soft text-ink" : "text-ink-secondary enabled:hover:bg-surface-hover")}
                >
                  {open ? <ChevronDown className="size-3.5 shrink-0" aria-hidden /> : <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
                  <span className="min-w-0 flex-1">{title}</span>
                  {open ? null : <OpenComments count={items.reduce((sum, i) => sum + (openComments.get(i.part) ?? 0), 0)} />}
                  <span className="font-normal text-ink-muted tabular-nums">{count.finished}/{count.total}</span>
                </button>
              </h3>
              {open ? (
                <ul className="flex flex-col">
                  {items.map((item) => <OutlineRow key={item.part} item={item} current={item.part === selected} onSelect={onSelect} openComments={openComments.get(item.part) ?? 0} editable={editable?.(item) ?? false} />)}
                </ul>
              ) : null}
              {title === FINDINGS_CHAPTER && items.length === 0 ? (
                <p className="px-2 py-1.5 text-body-sm text-ink-muted">{findingsError ? `Could not load the findings: ${findingsError}` : "No findings yet."}</p>
              ) : null}
              {title === FINDINGS_CHAPTER && open && !searching && onAddFinding ? (
                <Button type="button" variant="quiet" size="sm" className="mt-1 text-brand hover:text-brand-hover" leadingIcon={<Plus aria-hidden />} onClick={onAddFinding}>Add finding</Button>
              ) : null}
            </section>
          );
        })}
        {shown.length === 0 ? <p className="px-2 py-4 text-body-sm text-ink-muted">Nothing matches your search.</p> : null}
      </div>
    </nav>
  );
}

function OpenComments({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null;
  const label = plural(count, "open comment");
  return <span role="img" aria-label={label} title={label} className={cn("min-w-4 shrink-0 rounded-full bg-ink px-1 text-center text-[11px] leading-4 font-medium text-bg tabular-nums", className)}>{count}</span>;
}

type RowProps = { item: OutlineItem; current: boolean; onSelect: (part: string) => void; openComments: number; editable: boolean };

function OutlineRow({ item, current, onSelect, openComments, editable }: RowProps) {
  const { finding } = item;
  const severity = finding && toSeverityKey(finding.severity);
  return (
    <li>
      <button
        type="button"
        aria-current={current || undefined}
        onClick={() => onSelect(item.part)}
        className={cn("flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left focus-ring", current ? "bg-brand-soft" : "hover:bg-surface-hover")}
      >
        {severity ? <span role="img" aria-label={SEVERITY_META[severity].label} title={SEVERITY_META[severity].label} className={cn("mt-1.5 size-2.5 shrink-0 rounded-xs", SEVERITY_SOLID[severity])} /> : null}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-sm font-medium text-ink" title={item.name}>{item.number ? `${item.number}  ` : ""}{item.name}</span>
          {finding ? <span className="block truncate text-caption text-ink-muted">{[finding.finding_code, finding.asset?.asset_name].filter(Boolean).join(" · ")}</span> : null}
          {editable ? <span className="block text-caption font-medium text-success">You can edit</span> : null}
          {item.excluded ? <span className="block text-caption text-ink-muted">Closed, not in the report</span> : null}
        </span>
        <OpenComments count={openComments} className="mt-0.5" />
        <PartStatusIcon status={item.status} className="mt-0.5" />
      </button>
    </li>
  );
}
