import { cn } from "@/shared/lib/cn";

type Props<T extends string> = { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void };

/** Pilihan pendek yang langsung mengganti isi di bawahnya. */
export function Segmented<T extends string>({ label, value, options, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="flex h-8 w-fit shrink-0 items-center gap-0.5 rounded-md bg-surface-subtle p-1">
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cn("h-full rounded-sm px-2 text-xs whitespace-nowrap tabular-nums focus-ring", value === key ? "bg-surface text-ink shadow-float" : "text-ink-muted hover:text-ink")}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
