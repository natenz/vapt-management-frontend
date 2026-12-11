import { useSearchParams } from "react-router";
import { useAccess } from "@/entities/session";
import { PageHeader } from "@/shared/ui/page-header";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs, TabsContent } from "@/shared/ui/tabs";
import { CalendarTab } from "./calendar-tab";
import { HolidayTab } from "./holiday-tab";

const TABS = ["kalender", "libur"] as const;
type Tab = (typeof TABS)[number];

/** Kalender tim berbentuk Gantt dan daftar hari libur. */
export function CalendarPage() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "kalender";
  const access = useAccess();
  const isAdmin = access.can("holidays", "can_create");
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
        <SegmentedTabsList aria-label="Calendar sections" className="self-start">
          <SegmentedTabsTrigger value="kalender">Calendar</SegmentedTabsTrigger>
          <SegmentedTabsTrigger value="libur">Holidays</SegmentedTabsTrigger>
        </SegmentedTabsList>
        <TabsContent value="kalender" className="mt-0">
          <CalendarTab isPentester={isPentester} />
        </TabsContent>
        <TabsContent value="libur" className="mt-0">
          <HolidayTab canManage={isAdmin} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
