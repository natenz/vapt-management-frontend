import type { Access } from "@/shared/lib/access";

/**
 * Reviewer laporan: role berkecakupan assigned yang boleh approve report (technical writer). Laporan terbuka sejak
 * awal baginya; role lain melihat laporan mulai tahap Initial Report.
 */
export const isReportReviewer = (access: Access) => access.scope === "assigned" && access.can("report", "can_approve");
