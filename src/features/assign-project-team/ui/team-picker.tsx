import { Circle, Trash2 } from "lucide-react";
import type { User } from "@/entities/user";
import { Button } from "@/shared/ui/button";
import { Combobox, type ComboOption } from "@/shared/ui/combobox";
import { StatusBadge } from "@/shared/ui/badge";
import { Field } from "@/shared/ui/input";

export type TeamPickerProps = {
  value: number[];
  onChange: (ids: number[]) => void;
  pentesters: User[];
  writers: User[];
  /** sys_user_id -> total mandays aktif (dari BE). Writer tidak punya mandays, jadi tidak ditampilkan. */
  workload: Record<number, number>;
  /** Bulan beban dihitung, mis. "November 2026". */
  monthLabel?: string;
};

const name = (u: User) => u.profile?.full_name ?? u.username;

/**
 * Pilih anggota tim lewat select + tombol tambah. Mandays pentester bulan itu ditampilkan
 * sebagai info saja: belum ada aturan resmi batas beban per orang, jadi tidak ada tanda "lewat batas".
 */
export function TeamPicker({ value, onChange, pentesters, writers: allWriters, workload, monthLabel }: TeamPickerProps) {
  const mdOf = (u: User) => workload[u.sys_user_id] ?? 0;
  const isPentester = (u: User) => pentesters.some((p) => p.sys_user_id === u.sys_user_id);
  // Yang punya dua role cukup muncul sekali, sebagai pentester.
  const writers = allWriters.filter((w) => !isPentester(w));
  const all = [...pentesters, ...writers].filter((u) => u.profile?.user_id);
  const chosen = all.filter((u) => value.includes(u.profile!.user_id));
  const toOpt = (group: string) => (u: User): ComboOption => ({
    value: String(u.profile!.user_id),
    label: name(u),
    group,
    hint: isPentester(u) ? `${mdOf(u)} md` : undefined,
  });
  const options = [
    ...pentesters.filter((u) => u.profile?.user_id && !value.includes(u.profile.user_id)).map(toOpt("Pentester")),
    ...writers.filter((u) => u.profile?.user_id && !value.includes(u.profile.user_id)).map(toOpt("Technical Writer")),
  ];

  return (
    <div className="flex flex-col gap-4">
      <Field label="Team members" helper={`Type a name to search, then select. Number = pentester mandays${monthLabel ? ` in ${monthLabel}` : ""} (reset monthly).`}>
        {(f) => (
          <Combobox
            {...f}
            options={options}
            placeholder="Search pentester or writer name"
            emptyText="No matching person"
            onSelect={(v) => onChange([...value, Number(v)])}
          />
        )}
      </Field>

      {chosen.length === 0 ? (
        <p className="text-body-sm text-ink-muted">No members selected yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
          {chosen.map((u) => {
            return (
              <li key={u.sys_user_id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex flex-col">
                  <span className="text-title-sm text-ink">{name(u)}</span>
                  <span className="text-body-sm text-ink-muted">{isPentester(u) ? "Pentester" : "Technical Writer"}</span>
                </span>
                <span className="flex items-center gap-3">
                  {isPentester(u) ? (
                    <StatusBadge tone="neutral" icon={<Circle className="fill-current" aria-hidden />}>
                      {mdOf(u)} md
                    </StatusBadge>
                  ) : null}
                  <Button
                    type="button"
                    variant="quiet"
                    aria-label={`Remove ${name(u)}`}
                    onClick={() => onChange(value.filter((x) => x !== u.profile!.user_id))}
                  >
                    <Trash2 />
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
