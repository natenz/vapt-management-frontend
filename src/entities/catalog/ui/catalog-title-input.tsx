import { X } from "lucide-react";
import type { ComponentPropsWithoutRef } from "react";
import { SuggestInput } from "@/shared/ui/suggest-input";
import type { CatalogVulna } from "../model/types";

type Props = Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange"> & {
  value: string;
  onChange: (text: string) => void;
  /** Entri yang boleh dipilih (sudah disaring per tipe asset). */
  entries: CatalogVulna[];
  onPick: (entry: CatalogVulna, typed: boolean) => void;
  /** Nama entri yang terkait sekarang; null bila temuan tidak memakai katalog. */
  linked: string | null;
  /** Tidak diisi bila kaitan tidak bisa dilepas. */
  onUnlink?: () => void;
};

/** Judul temuan sekaligus pilihan katalog, supaya tidak ada dua isian yang terasa sama. */
export function CatalogTitleInput({ entries, onPick, linked, onUnlink, ...input }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <SuggestInput
        {...input}
        listLabel="From catalog"
        options={entries.map((c) => ({ value: String(c.vulna_id), label: c.title, hint: c.severity }))}
        onPick={(value, typed) => {
          const entry = entries.find((c) => String(c.vulna_id) === value);
          if (entry) onPick(entry, typed);
        }}
      />
      {linked ? (
        <div role="group" aria-label="Catalog link" className="flex items-center gap-2 self-start rounded-sm border border-border bg-surface-subtle px-2 py-1 text-caption text-ink-secondary">
          From catalog:
          <span data-slot="catalog-link-name" className="font-medium text-ink">{linked}</span>
          {onUnlink ? (
            <button type="button" aria-label="Remove catalog link" className="rounded-xs focus-ring hover:text-ink" onClick={onUnlink}>
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
