import { Calculator } from "lucide-react";
import { useId, useState } from "react";
import {
  buildV31Vector,
  CVSS_V3_METRICS,
  cvssBaseScore,
  cvssRating,
  normalizeCvssInput,
  parseCvssScore,
  parseCvssVector,
  ratingSeverity,
  withMetric,
} from "@/shared/lib/cvss";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";

const selectClass = "h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-disabled";

export type CvssInputProps = {
  vector: string;
  /** Skor yang diketik: skor manual (tanpa vektor) atau skor v4.0 dari sumbernya. Tidak terpakai untuk vektor v3.x. */
  score: string;
  onVectorChange: (vector: string) => void;
  onScoreChange: (score: string) => void;
  onBlur?: () => void;
  /** Error dari validasi form (merah), terpisah dari petunjuk langsung saat mengetik. */
  vectorError?: string;
  scoreError?: string;
  /** Severity temuan yang dipilih; hanya dipakai untuk peringatan bila berbeda dari rating CVSS. */
  severity?: string;
  /** Teks CVSS lama dari BE; ditampilkan baca-saja bila tidak bisa dibaca sebagai vektor lengkap. */
  legacyText?: string | null;
  disabled?: boolean;
};

/**
 * Input CVSS: kolom vektor (boleh ditempel), kalkulator 8 metrik v3.1, pratinjau skor dan rating, serta kolom skor
 * untuk v4.0 atau tanpa vektor. Murni terkontrol: nilai form adalah satu-satunya sumber kebenaran, pilihan
 * kalkulator dan pratinjau diturunkan dari situ. Hanya draf pilihan yang belum lengkap (vektor masih kosong) yang
 * disimpan lokal, supaya memilih satu-dua metrik tidak menimpa isian apa pun.
 */
export function CvssInput({ vector, score, onVectorChange, onScoreChange, onBlur, vectorError, scoreError, severity, legacyText, disabled }: CvssInputProps) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const normalized = normalizeCvssInput(vector);
  const parsed = normalized ? parseCvssVector(normalized) : null;
  const v3 = parsed?.ok && parsed.value.version !== "4.0" ? parsed.value : null;
  const v4 = parsed?.ok && parsed.value.version === "4.0";
  const invalid = parsed && !parsed.ok ? parsed.error : null;
  const typedScore = parseCvssScore(score);

  // Skor yang diketahui untuk pratinjau dan peringatan: hitungan v3.x, atau skor yang diketik (v4.0 / manual).
  const known = v3 ? cvssBaseScore(v3) : !invalid && typedScore.ok ? typedScore.value : null;
  const rating = known === null ? null : cvssRating(known);
  const mismatch = rating !== null && severity && ratingSeverity(rating).toLowerCase() !== severity.toLowerCase();

  const picks = v3 ? v3.metrics : draft;
  const calculatorLocked = Boolean(v4 || invalid);
  const onPick = (code: string, value: string) => {
    if (v3) return onVectorChange(withMetric(v3, code, value));
    const next = { ...draft, [code]: value };
    const built = buildV31Vector(next);
    if (built) {
      setDraft({});
      onVectorChange(built);
    } else {
      setDraft(next);
    }
  };

  const showLegacy = !normalized && Boolean(legacyText?.trim()) && /[^0-9.,\s]/.test(legacyText ?? "");

  return (
    <div className="flex flex-col gap-3">
      <Field
        label="CVSS"
        labelMeta={
          <Button type="button" variant="outline" className="h-8 px-2.5 text-xs" leadingIcon={<Calculator />} disabled={disabled} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
            Calculator
          </Button>
        }
        helper={invalid ?? "Paste a CVSS 3.1 vector or use the Calculator. The score is computed automatically."}
        error={vectorError}
      >
        {(f) => (
          <Input
            {...f}
            type="text"
            className="font-mono"
            spellCheck={false}
            autoComplete="off"
            placeholder="CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"
            value={vector}
            disabled={disabled}
            onChange={(e) => onVectorChange(e.target.value)}
            onBlur={onBlur}
          />
        )}
      </Field>

      {open ? (
        <fieldset id={panelId} disabled={disabled || calculatorLocked} className="flex min-w-0 flex-col gap-3 rounded-sm border border-border p-4">
          <legend className="px-1 text-button text-ink">CVSS 3.1 Calculator</legend>
          {v4 ? <p className="text-caption text-ink-muted">The calculator is for CVSS 3.x only. A 4.0 vector is not changed here.</p> : null}
          {invalid ? <p className="text-caption text-ink-muted">Calculator locked: fix or clear the vector first.</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {CVSS_V3_METRICS.map((m) => (
              <Field key={m.code} label={`${m.name} (${m.code})`}>
                {(f) => (
                  <select {...f} className={selectClass} value={picks[m.code] ?? ""} onChange={(e) => onPick(m.code, e.target.value)}>
                    <option value="" disabled>Select</option>
                    {m.values.map((val) => <option key={val.code} value={val.code}>{`${val.name} (${val.code})`}</option>)}
                  </select>
                )}
              </Field>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div aria-live="polite" className="flex flex-col gap-2">
        {known !== null && rating !== null ? (
          <p className="text-body-sm text-ink">
            <span className="font-medium tabular">{`Score ${known.toFixed(1)} · ${rating}`}</span>
            {v3 ? <span className="text-ink-muted"> (computed from the vector)</span> : null}
          </p>
        ) : null}
        {v4 ? (
          <p className="text-caption text-ink-muted">CVSS 4.0: the score is not computed automatically. Enter it from its source, for example NVD.</p>
        ) : null}
        {mismatch && rating !== null && known !== null ? (
          <Alert
            tone="warning"
            compact
            title={`Score ${known.toFixed(1)} (${rating}) does not match severity ${severity}. That is fine if intended.`}
          />
        ) : null}
      </div>

      {!v3 && !invalid ? (
        <Field
          label="CVSS score"
          helper={v4 ? "Required for this vector." : "Optional. Leave it empty, or enter a vector above so the score is computed."}
          error={scoreError}
        >
          {(f) => (
            <Input
              {...f}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Example: 7.5"
              value={score}
              disabled={disabled}
              onChange={(e) => onScoreChange(e.target.value)}
              onBlur={onBlur}
            />
          )}
        </Field>
      ) : null}

      {showLegacy ? (
        <p className="text-caption text-ink-muted">
          Old entry that cannot be read as a complete vector yet: <code className="break-all">{legacyText}</code>
        </p>
      ) : null}
    </div>
  );
}
