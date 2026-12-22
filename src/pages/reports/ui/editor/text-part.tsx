import { RotateCcw } from "lucide-react";
import { useEffect } from "react";
import type { ReportPart } from "@/entities/report";
import { Button } from "@/shared/ui/button";
import { Field, FieldGroup } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { cn } from "@/shared/lib/cn";
import { OBJECTIVE, PROJECT_SUMMARY } from "../../model/parts";
import { MAX_TEXT, textSession, textSnapshot } from "../../model/sessions";
import { useAutosave, type RegisterSave } from "../../model/use-autosave";
import { ConflictNotice } from "./conflict-notice";

type Props = { projectId: number; part: string; parts: ReportPart[]; onSaved: (part: ReportPart) => void; register: RegisterSave };

/** Satu teks bawaan template. Bagian 1.2 punya dua: pembuka dan tujuan; tabel lainnya dari data proyek. */
export function TextPart({ projectId, part, parts, onSaved, register }: Props) {
  const fields: Record<string, string> = part === PROJECT_SUMMARY ? { [PROJECT_SUMMARY]: "Opening text", [OBJECTIVE]: "Objective" } : { [part]: "Text" };
  const keys = Object.keys(fields);
  const [session, { draft, conflicts }] = useAutosave(() => textSession(projectId, parts, keys, onSaved), register);
  const joined = keys.join();
  useEffect(() => { session.adopt(textSnapshot(parts, joined.split(","))); }, [session, parts, joined]);

  return (
    <FieldGroup>
      <ConflictNotice draft={draft} conflicts={conflicts} labels={fields} onResolve={(field, keep) => void session.resolve(field, keep)} />
      {keys.map((key) => {
        const text = draft[key] ?? "";
        const template = parts.find((p) => p.part === key)?.template_text ?? "";
        return (
          <Field
            key={key}
            label={fields[key]!}
            error={text.length > MAX_TEXT ? `At most ${MAX_TEXT.toLocaleString("en-GB")} characters` : undefined}
            helper="Each line becomes a paragraph."
            labelMeta={
              <Button type="button" variant="link" size="sm" leadingIcon={<RotateCcw aria-hidden />} disabled={text === template} onClick={() => session.update({ [key]: template })}>
                Use template text
              </Button>
            }
          >
            {(f) => <Textarea {...f} lang="id" className={cn("field-sizing-content", keys.length === 1 ? "min-h-80" : "min-h-32")} value={text} onChange={(e) => session.update({ [key]: e.target.value })} />}
          </Field>
        );
      })}
      {part === PROJECT_SUMMARY ? <p className="text-body-sm text-ink-secondary">The project name, scope, method and period come from the project itself.</p> : null}
    </FieldGroup>
  );
}
