import { resolveCvss, type CvssResolution } from "@/shared/lib/cvss";
import type { Finding, FindingInput } from "./types";

/** Dua isian form CVSS temuan: teks vektor dan teks skor (skor hanya terpakai untuk v4.0 atau tanpa vektor). */
export type CvssFormValues = { cvss_vector: string; cvss_base_score: string };

type CvssPayload = Pick<FindingInput, "cvss_vector" | "cvss_base_score">;

function payloadOf(r: CvssResolution): CvssPayload {
  switch (r.kind) {
    case "manual":
      return { cvss_base_score: r.score };
    case "v3":
      return { cvss_vector: r.vector };
    case "v4":
      return { cvss_vector: r.vector, cvss_base_score: r.score };
    default:
      return {};
  }
}

/**
 * Buat temuan: keadaan CVSS lengkap, atau tidak ada kunci CVSS sama sekali. Teks lama `cvss_score` tidak dikirim lagi.
 * Isian yang rusak tidak menghasilkan apa pun; validasi form yang menolaknya sebelum sampai sini.
 */
export function toFindingCvssPayload(values: CvssFormValues): CvssPayload {
  return payloadOf(resolveCvss(values.cvss_vector, values.cvss_base_score));
}

/**
 * Edit temuan: tidak ada kunci CVSS bila keadaannya tidak berubah dari `initial`, jadi menyimpan temuan lama (skor
 * tanpa vektor, vektor terpotong) tidak menulis ulang CVSS-nya. Bila berubah, yang dikirim selalu keadaan lengkap,
 * bukan selisih: BE membaca "skor saja" sebagai skor manual dan menghapus vektornya, jadi v4.0 yang hanya diganti
 * skornya harus ikut mengirim vektornya.
 */
export function toFindingCvssUpdate(current: CvssFormValues, initial: CvssFormValues): CvssPayload {
  const now = resolveCvss(current.cvss_vector, current.cvss_base_score);
  if (now.kind === "invalid") return {};
  if (JSON.stringify(now) === JSON.stringify(resolveCvss(initial.cvss_vector, initial.cvss_base_score))) return {};
  switch (now.kind) {
    case "none":
      return { cvss_vector: "" }; // vektor kosong tanpa skor = kosongkan semua CVSS
    case "manual":
      return { cvss_vector: "", cvss_base_score: now.score }; // vektor kosong + skor = skor manual, vektor dihapus
    default:
      return payloadOf(now);
  }
}

/** Isian awal form edit dari temuan tersimpan. */
export function cvssFormValuesOf(f: Pick<Finding, "cvss_vector" | "cvss_base_score">): CvssFormValues {
  return { cvss_vector: f.cvss_vector ?? "", cvss_base_score: f.cvss_base_score != null ? String(f.cvss_base_score) : "" };
}
