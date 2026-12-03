import { resolveCvss } from "./resolve";

type RefineCtx = {
  addIssue: (issue: { code: "custom"; path: (string | number)[]; message: string }) => void;
};

/**
 * Aturan zod bersama untuk form dengan field `cvss_vector` dan `cvss_base_score` (keduanya string): vektor harus
 * sah, skor v4.0 wajib, dan skor manual harus 0 sampai 10. Pakai di `superRefine` form temuan, edit, dan katalog.
 */
export function refineCvss(values: { cvss_vector: string; cvss_base_score: string }, ctx: RefineCtx): void {
  const r = resolveCvss(values.cvss_vector, values.cvss_base_score);
  if (r.kind === "invalid") {
    ctx.addIssue({ code: "custom", path: [r.field === "vector" ? "cvss_vector" : "cvss_base_score"], message: r.error });
  }
}
