import { cn } from "@/shared/lib/cn";

const METHOD_TONE: Record<string, string> = { GET: "text-success", PUT: "text-warning", PATCH: "text-warning", DELETE: "text-error" };

/** Satu endpoint server: method berwarna diikuti path-nya. */
export function RouteChip({ route }: { route: { method: string; path: string } }) {
  return (
    <code className="rounded-xs border border-border bg-surface px-1.5 text-caption break-all text-ink-secondary">
      <b className={cn("mr-1 font-medium", METHOD_TONE[route.method] ?? "text-ink")}>{route.method}</b>
      <span>{route.path}</span>
    </code>
  );
}
