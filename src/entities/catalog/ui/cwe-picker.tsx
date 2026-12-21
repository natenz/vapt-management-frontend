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
 * Pilih satu atau beberapa CWE dari pustaka. Selama pustaka belum disinkronkan (atau gagal dimuat), tetap isian teks biasa
 * supaya form tidak bergantung pada unduhan MITRE.
 */
export function CwePicker({ id, value, onChange, ...aria }: Props) {
  const cwes = useQuery({ queryKey: ["cwes"], queryFn: listCwes, retry: false, staleTime: 5 * 60_000 });
  const rows = cwes.data ?? [];
  if (rows.length === 0) {
    return <Input id={id} {...aria} maxLength={255} placeholder="CWE-79" value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  // Beberapa CWE disimpan sebagai satu teks: "CWE-89, CWE-79".
  const items = value.split(/[,;]/).map((v) => v.trim()).filter(Boolean);
  const nameOf = (item: string) => {
    const row = rows.find((r) => `CWE-${r.cwe_id}` === item.toUpperCase());
    return row ? `CWE-${row.cwe_id} · ${row.name}` : item;
  };
  return (
    <div className="flex flex-col gap-2">
      {items.length > 0 ? (
        <ul aria-label="Selected CWE" className="flex flex-col divide-y divide-border rounded-sm border border-border">
          {items.map((item) => (
            <li key={item} className="flex items-center justify-between gap-2 px-3 py-2 text-body-sm text-ink">
              <span>{nameOf(item)}</span>
              <button type="button" aria-label={`Remove ${item}`} className="shrink-0 rounded-xs text-ink-muted focus-ring hover:text-ink" onClick={() => onChange(items.filter((x) => x !== item).join(", "))}>
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Combobox
        id={id}
        {...aria}
        placeholder={items.length > 0 ? "Add CWE by ID or name" : "Search CWE ID or name"}
        options={rows.filter((r) => !items.some((item) => item.toUpperCase() === `CWE-${r.cwe_id}`)).map((r) => ({
          value: `CWE-${r.cwe_id}`,
          label: `CWE-${r.cwe_id} · ${r.name}`,
          hint: r.mapping === "discouraged" || r.mapping === "prohibited" ? "Avoid for mapping" : undefined,
        }))}
        onSelect={(picked) => onChange([...items, picked].join(", "))}
      />
    </div>
  );
}
