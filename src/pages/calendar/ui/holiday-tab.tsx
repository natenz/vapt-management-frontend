import { useQuery } from "@tanstack/react-query";
import { CalendarOff, ChevronLeft, ChevronRight } from "lucide-react";
import { useSearchParams } from "react-router";
import { listHolidays } from "@/entities/calendar";
import { AddHolidayButton, DeleteHolidayButton } from "@/features/manage-holidays";
import { fmtDate } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export function HolidayTab({ canAdd, canDelete }: { canAdd: boolean; canDelete: boolean }) {
  const [sp, setSp] = useSearchParams();
  const year = Number(sp.get("tahun")) || new Date().getFullYear();
  const setYear = (y: number) =>
    setSp(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set("tahun", String(y));
        return p;
      },
      { replace: true },
    );
  const holidays = useQuery({ queryKey: ["holidays", year], queryFn: () => listHolidays(year) });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 basis-64 text-body-sm text-ink-muted">
          Saturdays and Sundays are never working days. Holidays here reduce every pentester's effective working days and are shaded in the calendar.
        </p>
        {canAdd ? <AddHolidayButton /> : null}
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" aria-label="Previous year" onClick={() => setYear(year - 1)}>
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        <span className="min-w-16 text-center text-title-sm text-ink tabular-nums">{year}</span>
        <Button type="button" variant="outline" size="icon" aria-label="Next year" onClick={() => setYear(year + 1)}>
          <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
      {holidays.error ? (
        <Alert tone="error" title="Holidays could not be loaded">
          {holidays.error.message}
        </Alert>
      ) : holidays.isLoading ? (
        <Skeleton className="h-32" />
      ) : (holidays.data ?? []).length === 0 ? (
        <EmptyState icon={<CalendarOff />} title={`No holidays yet in ${year}`} description="Add national or internal holidays here." />
      ) : (
        <Table boxed aria-label={`Holidays ${year}`}>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Name</TableHead>
              {canDelete ? <TableHead>Actions</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(holidays.data ?? []).map((h) => (
              <TableRow key={h.holiday_id}>
                <TableCell>{fmtDate(h.date)}</TableCell>
                <TableCell>{h.name}</TableCell>
                {canDelete ? (
                  <TableCell>
                    <DeleteHolidayButton holiday={h} />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
