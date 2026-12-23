import { canEditFinding, type Finding } from "@/entities/finding";
import type { Access } from "@/shared/lib/access";

/**
 * Cermin aturan report di BE (mayEditPart di service/report_service.go). Hak "Whole report" mengedit semuanya; hak
 * Report update saja hanya temuan yang memang boleh ia ubah, dan bagian lainnya dibaca dan dikomentari.
 */
export function reportAccess(access: Access, me: number | undefined) {
  const whole = access.can("report_all", "can_update");
  const editor = whole || access.can("report", "can_update");
  return {
    /** Punya editor; tanpa ini report hanya dibaca, diunduh, dan dikomentari. */
    editor,
    /** Mengedit semua bagian, menambah temuan, dan menambah atau menghapus foto. */
    whole,
    canComment: access.can("report", "can_create"),
    canEdit: ({ finding }: { finding?: Finding }) => whole || (editor && finding !== undefined && canEditFinding(access, finding.pentester_id === me)),
  };
}
export type ReportAccess = ReturnType<typeof reportAccess>;
