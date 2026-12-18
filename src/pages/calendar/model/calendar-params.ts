/** Isi alamat halaman Calendar: filter berupa daftar id dipisah koma, dan kunci urutan. */
import { DEFAULT_PERSON_SORT, isPersonSortKey, type PersonSortKey } from "@/shared/lib/person-sort";

/** "5,6" menjadi [5, 6]; alamat lama dengan satu id ("6") tetap terbaca. Yang bukan id sah dibuang. */
export function parseIds(raw: string | null): number[] {
  if (!raw) return [];
  const ids = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => /^\d+$/.test(part))
    .map(Number)
    .filter((id) => id > 0);
  return [...new Set(ids)];
}

export const writeIds = (ids: readonly number[]) => ids.join(",");

export const parseCalendarSort = (raw: string | null): PersonSortKey =>
  isPersonSortKey(raw) ? raw : DEFAULT_PERSON_SORT;
