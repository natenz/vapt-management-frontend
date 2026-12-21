import type { ReactNode } from "react";

export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="text-caption text-ink-muted">{title}</h3>
      <div className="mt-1 whitespace-pre-line break-words text-body-sm text-ink-secondary">{children}</div>
    </section>
  );
}
