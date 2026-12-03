import { scopeWarning, testMethodLabel, type ProjectDetail } from "@/entities/project";
import { EditProjectScope } from "@/features/edit-project-scope";
import { Alert } from "@/shared/ui/alert";

/** Teks bebas dari PM/Tech Lead: baris baru dipertahankan, kolom kosong ditandai agar tidak terlihat seperti rusak. */
function Text({ value }: { value?: string }) {
  const text = (value ?? "").trim();
  return text ? (
    <span className="whitespace-pre-wrap break-words text-body-sm text-ink">{text}</span>
  ) : (
    <span className="text-body-sm text-ink-muted">Belum diisi</span>
  );
}

/**
 * Kartu "Ruang lingkup & otorisasi" di tab Ringkasan (revisi rapat 24 Nov, butir 4). Terlihat oleh semua yang
 * membuka proyek, termasuk pentester yang perlu tahu batasan pengujian. Peringatan RoE kosong hanya pengingat.
 */
export function ProjectScopeCard({ project }: { project: ProjectDetail }) {
  const warning = scopeWarning(project);
  return (
    <section aria-label="Ruang lingkup & otorisasi" className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-title-md text-ink">Ruang lingkup &amp; otorisasi</h2>
        <EditProjectScope project={project} />
      </div>
      {warning ? <Alert tone="warning" title={warning} compact /> : null}
      <dl className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <dt className="text-caption text-ink-muted">Metode pengujian</dt>
          <dd className="text-body-sm text-ink">{testMethodLabel(project.test_method)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-caption text-ink-muted">Batasan ruang lingkup</dt>
          <dd><Text value={project.scope_notes} /></dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-caption text-ink-muted">Rules of engagement</dt>
          <dd><Text value={project.rules_of_engagement} /></dd>
        </div>
      </dl>
    </section>
  );
}
