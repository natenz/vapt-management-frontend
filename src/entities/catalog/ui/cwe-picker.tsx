import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Combobox } from "@/shared/ui/combobox";
import { Input } from "@/shared/ui/input";
import { listCwes } from "../api";

type Props = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

/**
 * Pilih CWE dari pustaka. Selama pustaka belum disinkronkan (atau gagal dimuat), tetap isian teks biasa
 * supaya form tidak bergantung pada unduhan MITRE.
 */
export function CwePicker({ id, value, onChange, ...aria }: Props) {
  const cwes = useQuery({ queryKey: ["cwes"], queryFn: listCwes, retry: false, staleTime: 5 * 60_000 });
  const rows = cwes.data ?? [];
  if (rows.length === 0) {
    return <Input id={id} {...aria} maxLength={255} placeholder="CWE-79" value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  const picked = rows.find((r) => `CWE-${r.cwe_id}` === value.trim().toUpperCase());
  return (
    <div className="flex flex-col gap-2">
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-surface-subtle px-3 py-2 text-body-sm text-ink">
          <span>{picked ? `CWE-${picked.cwe_id} · ${picked.name}` : value}</span>
          <button type="button" aria-label="Remove CWE" className="shrink-0 rounded-xs text-ink-muted focus-ring hover:text-ink" onClick={() => onChange("")}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
      <Combobox
        id={id}
        {...aria}
        placeholder={value ? "Change CWE" : "Search CWE ID or name"}
        options={rows.map((r) => ({
          value: `CWE-${r.cwe_id}`,
          label: `CWE-${r.cwe_id} · ${r.name}`,
          hint: r.mapping === "discouraged" || r.mapping === "prohibited" ? "Avoid for mapping" : undefined,
        }))}
        onSelect={onChange}
      />
    </div>
  );
}
