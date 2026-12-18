/**
 * Warna proyek di jadwal (Calendar dan Resource timeline): satu proyek satu warna, siapa pun yang
 * mengerjakannya. Warna dipilih dari id proyek, jadi sama di kedua halaman, di semua rentang tanggal
 * dan di bawah filter apa pun. Merah sengaja tidak dipakai karena dibaca sebagai bahaya. Setelah palet
 * habis warnanya berulang; nama proyek tetap terbaca di kartu hover dan keterangan.
 *
 * Nama kelas ditulis utuh supaya Tailwind menemukannya.
 */
export interface ProjectColor {
  /** Isian penuh untuk batang kalender dan titik keterangan. */
  solid: string;
  /** Isian lembut dengan garis kiri untuk baris timeline. */
  tint: string;
}

const PALETTE: readonly ProjectColor[] = [
  { solid: "bg-blue-500", tint: "bg-blue-100 text-blue-900 border-blue-500 dark:bg-blue-400/20 dark:text-blue-200" },
  { solid: "bg-emerald-500", tint: "bg-emerald-100 text-emerald-900 border-emerald-500 dark:bg-emerald-400/20 dark:text-emerald-200" },
  { solid: "bg-amber-500", tint: "bg-amber-100 text-amber-900 border-amber-500 dark:bg-amber-400/20 dark:text-amber-200" },
  { solid: "bg-violet-500", tint: "bg-violet-100 text-violet-900 border-violet-500 dark:bg-violet-400/20 dark:text-violet-200" },
  { solid: "bg-cyan-500", tint: "bg-cyan-100 text-cyan-900 border-cyan-500 dark:bg-cyan-400/20 dark:text-cyan-200" },
  { solid: "bg-orange-500", tint: "bg-orange-100 text-orange-900 border-orange-500 dark:bg-orange-400/20 dark:text-orange-200" },
  { solid: "bg-fuchsia-500", tint: "bg-fuchsia-100 text-fuchsia-900 border-fuchsia-500 dark:bg-fuchsia-400/20 dark:text-fuchsia-200" },
  { solid: "bg-lime-500", tint: "bg-lime-100 text-lime-900 border-lime-500 dark:bg-lime-400/20 dark:text-lime-200" },
  { solid: "bg-indigo-500", tint: "bg-indigo-100 text-indigo-900 border-indigo-500 dark:bg-indigo-400/20 dark:text-indigo-200" },
  { solid: "bg-teal-500", tint: "bg-teal-100 text-teal-900 border-teal-500 dark:bg-teal-400/20 dark:text-teal-200" },
];

export const PROJECT_PALETTE_SIZE = PALETTE.length;

export function projectColor(projectId: number): ProjectColor {
  return PALETTE[Math.abs(Math.trunc(projectId)) % PALETTE.length]!;
}

/** Proyek PM lain disamarkan server, jadi tidak punya id untuk diberi warna. */
export const HIDDEN_PROJECT_COLOR: ProjectColor = {
  solid: "bg-border-strong",
  tint: "bg-surface-subtle text-ink-secondary border-border-strong",
};
