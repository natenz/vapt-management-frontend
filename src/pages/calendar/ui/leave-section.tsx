import { useQuery } from "@tanstack/react-query";
import { PlaneTakeoff } from "lucide-react";
import { listLeaves } from "@/entities/calendar";
import { useAccess, useSession } from "@/entities/session";
import { AddLeaveButton, DeleteLeaveButton } from "@/features/manage-leave";
import { fmtDate } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

/** Cuti per resource di tab Holidays: siapa saja mencatat cutinya sendiri, Tech Lead untuk semua orang. */
export function LeaveSection({ year }: { year: number }) {
  const access = useAccess();
  const userId = useSession((s) => s.user?.sys_user_id);
  const canManageAll = access.can("leaves_all", "can_update");
  const canAdd = access.can("leaves", "can_create");
  const canDeleteOwn = access.can("leaves", "can_delete");
  const leaves = useQuery({
    queryKey: ["leaves", year],
    queryFn: () => listLeaves({ from: `${year}-01-01`, to: `${year}-12-31` }),
  });
  const rows = leaves.data ?? [];
  const mayRemove = (ownerId: number) => canManageAll || (canDeleteOwn && ownerId === userId);
  const showActions = rows.some((l) => mayRemove(l.sys_user_id));

  return (
    <section className="flex flex-col gap-4" aria-label="Leave">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-title-md text-ink">Leave</h2>
          <p className="text-body-sm text-ink-muted">
            When a resource is away. It is hatched on that person's row in the calendar. The reason is only visible to the person and the tech lead.
          </p>
        </div>
        {canAdd ? <AddLeaveButton canPickPerson={canManageAll} /> : null}
      </div>
      {leaves.error ? (
        <Alert tone="error" title="Leave could not be loaded">
          {leaves.error.message}
        </Alert>
      ) : leaves.isLoading ? (
        <Skeleton className="h-24" />
      ) : rows.length === 0 ? (
        <EmptyState icon={<PlaneTakeoff />} title={`No leave recorded in ${year}`} description="Recorded leave appears here." />
      ) : (
        <Table boxed aria-label={`Leave ${year}`}>
          <TableHeader>
            <TableRow>
              <TableHead>Resource</TableHead>
              <TableHead>Dates</TableHead>
              <TableHead>Working days</TableHead>
              <TableHead>Reason</TableHead>
              {showActions ? <TableHead>Actions</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((l) => (
              <TableRow key={l.leave_id}>
                <TableCell>{l.name}</TableCell>
                <TableCell className="tabular-nums">
                  {l.start_date === l.end_date ? fmtDate(l.start_date) : `${fmtDate(l.start_date)} – ${fmtDate(l.end_date)}`}
                </TableCell>
                <TableCell className="tabular-nums">{l.workdays}</TableCell>
                <TableCell>{l.reason || <span className="text-ink-muted">–</span>}</TableCell>
                {showActions ? <TableCell>{mayRemove(l.sys_user_id) ? <DeleteLeaveButton leave={l} /> : null}</TableCell> : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
