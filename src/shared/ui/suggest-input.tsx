import * as React from "react";
import { cn } from "@/shared/lib/cn";
import { filterOptions, type ComboOption } from "@/shared/ui/combobox";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";

type Props = Omit<React.ComponentPropsWithoutRef<"input">, "value" | "onChange"> & {
  value: string;
  onChange: (text: string) => void;
  options: ComboOption[];
  /** `typed` = saran dipilih sesudah mengetik (teksnya kata cari), bukan sekadar membuka daftar. */
  onPick: (value: string, typed: boolean) => void;
  /** Judul daftar, juga nama daftarnya untuk pembaca layar. */
  listLabel: string;
};

/** Isian bebas dengan saran: tulis sendiri, atau pilih satu dari daftar. */
export function SuggestInput({ value, onChange, options, onPick, listLabel, id, className, onClick, onKeyDown, ...props }: Props) {
  const [open, setOpen] = React.useState(false);
  /** null = belum mengetik sejak daftar dibuka, jadi semua saran tampil. */
  const [query, setQuery] = React.useState<string | null>(null);
  const [active, setActive] = React.useState(-1);
  const listId = React.useId();
  const shown = React.useMemo(() => (query === null ? options : filterOptions(options, query)), [options, query]);
  const expanded = open && shown.length > 0;

  const close = () => { setOpen(false); setQuery(null); setActive(-1); };
  /** Membuka daftar yang sedang tertutup mulai dari semua saran, bukan dari saringan ketikan sebelumnya. */
  const reveal = () => { if (!expanded) { setQuery(null); setActive(-1); } setOpen(true); };
  const choose = (o: ComboOption) => {
    const typed = Boolean(query?.trim());
    close();
    onPick(o.value, typed);
  };

  return (
    <Popover open={expanded} onOpenChange={(next) => { if (!next) close(); }}>
      <PopoverAnchor asChild>
        <div>
          <Input
            {...props}
            id={id}
            role="combobox"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            className={className}
            value={value}
            onChange={(e) => { onChange(e.target.value); setQuery(e.target.value); setActive(-1); setOpen(true); }}
            onClick={(e) => { onClick?.(e); reveal(); }}
            onKeyDown={(e) => {
              onKeyDown?.(e);
              if (e.key === "ArrowDown") {
                e.preventDefault();
                if (expanded) setActive((i) => Math.min(i + 1, shown.length - 1));
                else reveal();
              }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
              else if (e.key === "Enter" && expanded && shown[active]) { e.preventDefault(); choose(shown[active]); }
              else if (e.key === "Tab") close();
            }}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="max-h-72 w-(--radix-popover-trigger-width) overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => { if (id && (e.target as HTMLElement).id === id) e.preventDefault(); }}
        // Daftar dirender di luar dialog; tanpa ini pengunci gulir dialog membatalkan gulirnya.
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
      >
        <p aria-hidden className="px-3 pt-2 pb-1 text-overline text-ink-muted uppercase">{listLabel}</p>
        <ul id={listId} role="listbox" aria-label={listLabel} className="flex flex-col">
          {shown.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o)}
              className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-sm px-3 py-2 text-body-sm text-ink", i === active && "bg-surface-subtle")}
            >
              <span>{o.label}</span>
              {o.hint ? <span className="shrink-0 text-ink-muted">{o.hint}</span> : null}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
