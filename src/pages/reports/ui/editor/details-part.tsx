import { Plus, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { REPORT_TYPES, type ReportFormData } from "@/entities/report";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { changeCover, detailsErrors, detailsSession, type DetailsDraft } from "../../model/sessions";
import { useAutosave, type RegisterSave } from "../../model/use-autosave";
import { ConflictNotice } from "./conflict-notice";

const MAX_CONSULTANTS = 20;
const MAX_HISTORY = 30;

const LABELS: Record<keyof DetailsDraft, string> = {
  report_type: "Report type",
  version: "Version",
  report_date: "Report date",
  writer_name: "Technical Writer",
  consultants: "Cybersecurity Consultants",
  pm_name: "Project Manager",
  history: "Document history",
  include_screenshots: "Screenshots",
  include_closed: "Closed findings",
  watermark: "CONFIDENTIAL watermark",
};

const INCLUDE = ["include_screenshots", "include_closed", "watermark"] as const;

const describe = (field: keyof DetailsDraft, value: DetailsDraft[keyof DetailsDraft]) =>
  field === "history" ? (value as DetailsDraft["history"]).map((row) => [row.date, row.version, row.description].join("  ")).join("\n")
    : Array.isArray(value) ? value.join("\n")
      : typeof value === "boolean" ? (value ? "Included" : "Left out") : value;

type Props = { data: ReportFormData; onSaved: (data: ReportFormData) => void; register: RegisterSave };

/** Sampul, lembar pengesahan, riwayat dokumen, dan apa saja yang ikut dicetak. */
export function DetailsPart({ data, onSaved, register }: Props) {
  const [session, { draft, conflicts }] = useAutosave(() => detailsSession(data, onSaved), register);
  useEffect(() => {
    const { revision, ...values } = data.form;
    session.adopt({ values, version: revision });
  }, [session, data]);

  const errors = detailsErrors(draft);
  const update = (patch: Partial<DetailsDraft>) => session.update(patch);
  const setConsultant = (index: number, value: string) => update({ consultants: draft.consultants.map((c, i) => (i === index ? value : c)) });
  const setRow = (index: number, patch: Partial<DetailsDraft["history"][number]>) =>
    update({ history: draft.history.map((row, i) => (i === index ? { ...row, ...patch } : row)) });

  return (
    <FieldGroup>
      <ConflictNotice draft={draft} conflicts={conflicts} labels={LABELS} describe={describe} onResolve={(field, keep) => void session.resolve(field, keep)} />
      <Section title="Cover">
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
          <Field label={LABELS.report_type}>
            {(f) => (
              <Select value={draft.report_type} onValueChange={(type) => update(changeCover(draft, { report_type: type as DetailsDraft["report_type"] }))}>
                <SelectTrigger id={f.id}><SelectValue /></SelectTrigger>
                <SelectContent>{REPORT_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </Field>
          <Field label={LABELS.version} error={errors.version}>
            {(f) => <Input {...f} value={draft.version} onChange={(e) => update(changeCover(draft, { version: e.target.value }))} />}
          </Field>
        </div>
        <Field label={LABELS.report_date} error={errors.report_date}>
          {(f) => <Input type="date" {...f} value={draft.report_date} onChange={(e) => update(changeCover(draft, { report_date: e.target.value }))} />}
        </Field>
      </Section>

      <Section title="Approval sheet" note="An empty name leaves a blank line to sign by hand.">
        <Field label={LABELS.writer_name} error={errors.writer_name}>
          {(f) => <Input autoComplete="off" placeholder="Name" {...f} value={draft.writer_name} onChange={(e) => update({ writer_name: e.target.value })} />}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-button text-ink">{LABELS.consultants}</legend>
          {draft.consultants.map((name, i) => (
            <Row key={i} error={errors[`consultants.${i}`]} removeLabel={`Remove consultant ${i + 1}`} onRemove={() => update({ consultants: draft.consultants.filter((_, n) => n !== i) })}>
              <Input autoComplete="off" placeholder="Name" aria-label={`Consultant ${i + 1}`} aria-invalid={Boolean(errors[`consultants.${i}`]) || undefined} value={name} onChange={(e) => setConsultant(i, e.target.value)} />
            </Row>
          ))}
          <AddButton disabled={draft.consultants.length >= MAX_CONSULTANTS} onClick={() => update({ consultants: [...draft.consultants, ""] })}>Add consultant</AddButton>
        </fieldset>
        <Field label={LABELS.pm_name} error={errors.pm_name}>
          {(f) => <Input autoComplete="off" placeholder="Name" {...f} value={draft.pm_name} onChange={(e) => update({ pm_name: e.target.value })} />}
        </Field>
      </Section>

      <Section title={LABELS.history} note="The last row follows the cover as long as they are the same.">
        <div className="flex flex-col gap-2">
          {draft.history.map((row, i) => {
            const problem = errors[`history.${i}.date`] ?? errors[`history.${i}.version`] ?? errors[`history.${i}.description`];
            return (
              <Row key={i} error={problem} removeLabel={`Remove history row ${i + 1}`} onRemove={() => update({ history: draft.history.filter((_, n) => n !== i) })}>
                <div role="group" aria-label={`History row ${i + 1}`} className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2 @min-[28rem]:grid-cols-[9.5rem_4.5rem_minmax(0,1fr)]">
                  <Input type="date" aria-label="Date" aria-invalid={Boolean(errors[`history.${i}.date`]) || undefined} value={row.date} onChange={(e) => setRow(i, { date: e.target.value })} />
                  <Input aria-label="Version" aria-invalid={Boolean(errors[`history.${i}.version`]) || undefined} value={row.version} onChange={(e) => setRow(i, { version: e.target.value })} />
                  <Input className="col-span-2 @min-[28rem]:col-span-1" aria-label="Description" aria-invalid={Boolean(errors[`history.${i}.description`]) || undefined} value={row.description} onChange={(e) => setRow(i, { description: e.target.value })} />
                </div>
              </Row>
            );
          })}
          <AddButton disabled={draft.history.length >= MAX_HISTORY} onClick={() => update({ history: [...draft.history, { date: draft.report_date, version: draft.version, description: "" }] })}>Add row</AddButton>
        </div>
      </Section>

      <Section title="Include in the report">
        {INCLUDE.map((key) => (
          <label key={key} className="flex w-fit cursor-pointer items-center gap-2 text-body-sm text-ink">
            <Checkbox checked={draft[key]} onCheckedChange={(checked) => update({ [key]: checked === true })} />
            {LABELS[key]}
          </label>
        ))}
      </Section>
    </FieldGroup>
  );
}

export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div>
        <h4 className="text-title-sm text-ink">{title}</h4>
        {note ? <p className="mt-0.5 text-caption text-ink-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Row({ error, removeLabel, onRemove, children }: { error?: string; removeLabel: string; onRemove: () => void; children: ReactNode }) {
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
        {children}
        <Button type="button" variant="quiet" size="icon" className="mt-1" aria-label={removeLabel} onClick={onRemove}><X aria-hidden /></Button>
      </div>
      {error ? <p role="alert" className="mt-1 text-caption text-error">{error}</p> : null}
    </div>
  );
}

function AddButton({ children, ...props }: { children: string; disabled: boolean; onClick: () => void }) {
  return <Button type="button" variant="outline" size="sm" className="self-start" leadingIcon={<Plus aria-hidden />} {...props}>{children}</Button>;
}
