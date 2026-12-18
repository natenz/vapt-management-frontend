/**
 * Urutan orang di jadwal (Calendar dan Resource timeline). Kedua halaman memakai pilihan dan
 * pembanding yang sama; yang berbeda hanya cara masing-masing mengukur proyek dan beban.
 */
export type PersonSortKey = "name" | "projects" | "busy" | "free";

export const PERSON_SORT_OPTIONS: { value: PersonSortKey; label: string }[] = [
  { value: "name", label: "Name (A–Z)" },
  { value: "projects", label: "Most projects" },
  { value: "busy", label: "Busiest first" },
  { value: "free", label: "Most available first" },
];

export const DEFAULT_PERSON_SORT: PersonSortKey = "name";

export function isPersonSortKey(value: unknown): value is PersonSortKey {
  return PERSON_SORT_OPTIONS.some((option) => option.value === value);
}

export interface PersonSortMetrics {
  name: string;
  /** Jumlah proyek orang itu. */
  projects: number;
  /** Beban: hari kerja terisi (Calendar) atau mandays bulan ini (Resource). */
  load: number;
}

const byName = (a: PersonSortMetrics, b: PersonSortMetrics) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" });

const COMPARE: Record<PersonSortKey, (a: PersonSortMetrics, b: PersonSortMetrics) => number> = {
  name: byName,
  projects: (a, b) => b.projects - a.projects || byName(a, b),
  busy: (a, b) => b.load - a.load || byName(a, b),
  free: (a, b) => a.load - b.load || byName(a, b),
};

/** Salinan yang sudah terurut; yang sama ukurannya selalu menurut nama A sampai Z. */
export function sortPeople<T>(
  items: readonly T[],
  key: PersonSortKey,
  metrics: (item: T) => PersonSortMetrics,
): T[] {
  const compare = COMPARE[key];
  return items
    .map((item) => ({ item, metrics: metrics(item) }))
    .sort((a, b) => compare(a.metrics, b.metrics))
    .map((entry) => entry.item);
}
