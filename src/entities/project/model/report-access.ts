import type { Access } from "@/shared/lib/access";
import { statusBetween } from "./stages";

/**
 * Reviewer laporan: role berkecakupan assigned yang boleh approve report (technical writer). Laporan terbuka sejak
 * awal baginya; role lain melihat laporan mulai tahap Initial Report.
 */
export const isReportReviewer = (access: Access) => access.scope === "assigned" && access.can("report", "can_approve");

/** Report sebuah proyek boleh dibuka: punya hak baca, dan tahapnya sudah Initial Report (reviewer: kapan saja). */
export const canOpenReport = (access: Access, status: string) =>
  access.can("report") && (isReportReviewer(access) || statusBetween(status, "Initial Report", "Done"));
