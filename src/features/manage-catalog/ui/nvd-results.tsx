import { useId } from "react";
import { nvdSourceLabel, type NvdOption, type NvdResult } from "@/entities/catalog";
import { cn } from "@/shared/lib/cn";
import { fmtDate } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { optionKey } from "../model/cvss-source";

const chip = "rounded-sm bg-surface-subtle px-2 py-0.5 text-caption text-ink-secondary";

type Props = {
  pending: boolean;
  error?: string;
  result?: NvdResult;
  selectedKey?: string;
  onPick: (option: NvdOption) => void;
  onCopyDescription: () => void;
  copied: boolean;
};

/** Hasil pengambilan satu CVE: pilihan penilaian CVSS, lalu deskripsi NVD yang hanya disalin bila diminta. */
export function NvdResults({ pending, error, result, selectedKey, onPick, onCopyDescription, copied }: Props) {
  const name = useId();
  return (
    <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
      {pending ? <p className="text-body-sm text-ink-secondary">Fetching from NVD…</p> : null}
      {error ? <Alert tone="error" compact title={error} /> : null}
      {result?.stale ? (
        <Alert tone="warning" compact title={`NVD cannot be reached. Showing the copy from ${fmtDate(result.fetched_at)}.`} />
      ) : null}
      {result && result.options.length === 0 ? <p className="text-body-sm text-ink-secondary">NVD has not scored this CVE yet.</p> : null}
      {result ? <p className="text-label text-ink">{`Score from NVD for ${result.cve_id}`}</p> : null}
      {result && result.options.length > 0 ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-caption text-ink-muted">{`${result.options.length} assessments found. Pick one.`}</legend>
          {result.options.map((o) => {
            const key = optionKey(o);
            const checked = key === selectedKey;
            return (
              <label
                key={key}
                className={cn("flex cursor-pointer items-start gap-3 rounded-sm border p-3", checked ? "border-brand bg-brand-tint" : "border-border")}
              >
                <input type="radio" name={name} value={key} checked={checked} onChange={() => onPick(o)} className="mt-1 accent-brand focus-ring" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-body-sm font-medium text-ink tabular">{`${o.score.toFixed(1)} ${o.severity}`}</span>
                    <span className={chip}>{nvdSourceLabel(o.source)}</span>
                    <span className={chip}>{`v${o.version}`}</span>
                  </span>
                  <span className="font-mono text-caption break-all text-ink-muted">{o.vector}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : null}
      {result?.description ? (
        <div className="flex flex-col gap-2 rounded-sm border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-caption text-ink-secondary">{["NVD description (English)", result.cwes.join(", ")].filter(Boolean).join(" · ")}</p>
            <Button type="button" variant="outline" size="sm" disabled={copied} onClick={onCopyDescription}>
              Copy to description
            </Button>
          </div>
          <p className="line-clamp-3 text-caption text-ink-muted">{result.description}</p>
        </div>
      ) : null}
    </div>
  );
}
