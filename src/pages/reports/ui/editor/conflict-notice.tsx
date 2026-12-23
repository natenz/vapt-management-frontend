import type { Conflict } from "../../model/autosave";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { RichText } from "@/shared/ui/rich-text";

type Props<V> = {
  draft: V;
  conflicts: Conflict<V>[];
  labels: Partial<Record<keyof V, string>>;
  /** Isian yang bukan teks (daftar, foto) ditulis jadi teks supaya bisa dibandingkan. */
  describe?: (field: keyof V, value: V[keyof V]) => string;
  /** Isian berformat, ditampilkan dengan formatnya. */
  formatted?: readonly (keyof V)[];
  onResolve: (field: keyof V, keep: "mine" | "theirs") => void;
};

const asText = (value: unknown): string =>
  Array.isArray(value) ? value.map(asText).join("\n") : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value ?? "");

/** Isian yang diubah dua orang bersamaan. Tidak ada yang tertimpa sampai dipilih. */
export function ConflictNotice<V extends object>({ draft, conflicts, labels, describe = (_, value) => asText(value), formatted = [], onResolve }: Props<V>) {
  if (conflicts.length === 0) return null;
  return (
    <Alert tone="warning" title="Someone else changed this at the same time">
      <p>Your text is not saved yet. Choose which one to keep.</p>
      {conflicts.map(({ field, theirs }) => {
        const label = labels[field] ?? String(field);
        return (
          <section key={String(field)} aria-label={label} className="mt-3 flex flex-col gap-2">
            <h4 className="text-button text-ink">{label}</h4>
            {([["mine", "Yours", draft[field]], ["theirs", "Theirs", theirs]] as const).map(([keep, title, value]) => {
              const text = describe(field, value);
              return (
                <div key={keep} className="rounded-sm border border-border bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-ink-muted">{title}</span>
                    <Button type="button" size="sm" onClick={() => onResolve(field, keep)}>{keep === "mine" ? "Keep mine" : "Use theirs"}</Button>
                  </div>
                  {text && formatted.includes(field)
                    ? <RichText text={text} className="mt-1 max-h-40 overflow-y-auto text-ink" />
                    : <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap wrap-break-word text-ink">{text || "(empty)"}</p>}
                </div>
              );
            })}
          </section>
        );
      })}
    </Alert>
  );
}
