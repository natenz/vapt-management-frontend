import { Circle, CircleAlert, CircleCheck, CircleDot } from "lucide-react";
import { PART_STATUSES, type PartStatus } from "@/entities/report";
import { cn } from "@/shared/lib/cn";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { PART_STATUS_LABEL } from "../../model/parts";

const ICON = {
  in_progress: [Circle, "text-ink-muted"],
  ready_for_review: [CircleDot, "text-info"],
  needs_improvement: [CircleAlert, "text-warning"],
  finished: [CircleCheck, "text-success"],
} as const;

/** `decorative` kalau nama statusnya sudah tertulis di sebelahnya. */
export function PartStatusIcon({ status, className, decorative = false }: { status: PartStatus; className?: string; decorative?: boolean }) {
  const [Icon, color] = ICON[status];
  return <Icon {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": PART_STATUS_LABEL[status] })} className={cn("size-4 shrink-0", color, className)} />;
}

/** Status yang hanya dibaca. */
export function PartStatusText({ value }: { value: PartStatus }) {
  return <p className="flex h-8 shrink-0 items-center gap-2 text-body-sm text-ink-secondary"><PartStatusIcon status={value} decorative />{PART_STATUS_LABEL[value]}</p>;
}

export function PartStatusSelect({ value, disabled, onChange }: { value: PartStatus; disabled: boolean; onChange: (status: PartStatus) => void }) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(status) => onChange(status as PartStatus)}>
      <SelectTrigger aria-label="Status of this part" className="h-8 w-auto shrink-0 text-body-sm"><SelectValue /></SelectTrigger>
      <SelectContent align="end">
        {PART_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            <span className="flex items-center gap-2"><PartStatusIcon status={status} decorative />{PART_STATUS_LABEL[status]}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
