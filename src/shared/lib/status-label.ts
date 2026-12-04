/**
 * Nama status atau tahap proyek yang ditampilkan. "Remediasi" adalah nilai yang tersimpan di BE dan dipakai sebagai
 * kunci di banyak tempat, jadi hanya labelnya yang diubah ke bahasa Inggris.
 */
export function projectStatusLabel(name: string): string {
  return name === "Remediasi" ? "Remediation" : name;
}
