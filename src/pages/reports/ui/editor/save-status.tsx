import type { AutosaveState } from "../../model/autosave";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

/** Keadaan simpan otomatis. Selalu ada kata-katanya, bukan warna saja. */
export function SaveStatus({ state, onRetry }: { state: Pick<AutosaveState<object>, "status" | "message">; onRetry: () => void }) {
  const { status, message } = state;
  const busy = status === "dirty" || status === "saving";
  const bad = status === "invalid" || status === "failed" || status === "conflict";
  return (
    <div className="flex min-w-0 items-center gap-2 text-caption">
      <span
        aria-hidden
        className={cn("size-2 shrink-0 rounded-full", bad ? "bg-error" : busy ? "bg-ink-muted motion-safe:animate-pulse" : "bg-success")}
      />
      <p role="status" className={cn("min-w-0 wrap-break-word", bad ? "text-error" : "text-ink-secondary")}>
        {busy ? "Saving…" : status === "conflict" ? "Not saved: choose which text to keep" : bad ? `Not saved: ${message}` : "All changes saved"}
      </p>
      {status === "failed" ? <Button type="button" variant="link" size="sm" onClick={onRetry}>Try again</Button> : null}
    </div>
  );
}
