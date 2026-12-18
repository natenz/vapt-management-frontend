import { useSearchParams } from "react-router";
import { useAccess } from "@/entities/session";
import { PageHeader } from "@/shared/ui/page-header";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs, TabsContent } from "@/shared/ui/tabs";
import { CalendarTab } from "./calendar-tab";
import { HolidayTab } from "./holiday-tab";

type Tab = "kalender" | "libur";

/** Kalender tim berbentuk Gantt dan daftar hari libur. */
export function CalendarPage() {
  const [sp, setSp] = useSearchParams();
  const access = useAccess();
  const canSeeHolidays = access.can("holidays");
  const canSeeLeave = access.can("leaves");
  // Tab Holidays memuat hari libur kantor dan cuti; cukup salah satunya yang boleh dibaca.
  const canSeeTab = canSeeHolidays || canSeeLeave;
  const tab: Tab = sp.get("tab") === "libur" && canSeeTab ? "libur" : "kalender";
  // Yang hanya menjangkau proyek yang ditugaskan kepadanya melihat kalender kerjanya sendiri.
  const isPentester = access.scope === "assigned";

  const setTab = (next: string) =>
    setSp(
      () => {
        const p = new URLSearchParams();
        if (next !== "kalender") p.set("tab", next);
        return p;
      },
      { replace: true },
    );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Calendar"
        description={
          isPentester
            ? "Your working days and holidays. Click a name or bar to see the projects."
            : "Working days per pentester. Click a name or bar to see the projects."
        }
      />
      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-5">
        {canSeeTab ? (
          <SegmentedTabsList aria-label="Calendar sections" className="self-start">
            <SegmentedTabsTrigger value="kalender">Calendar</SegmentedTabsTrigger>
            <SegmentedTabsTrigger value="libur">Holidays</SegmentedTabsTrigger>
          </SegmentedTabsList>
        ) : null}
        <TabsContent value="kalender" className="mt-0">
          <CalendarTab isPentester={isPentester} />
        </TabsContent>
        {canSeeTab ? (
          <TabsContent value="libur" className="mt-0">
            <HolidayTab
              canSeeHolidays={canSeeHolidays}
              canSeeLeave={canSeeLeave}
              canAdd={access.can("holidays", "can_create")}
              canDelete={access.can("holidays", "can_delete")}
            />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
