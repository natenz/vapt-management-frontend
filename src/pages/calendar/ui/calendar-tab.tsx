import { useQuery } from "@tanstack/react-query";
import { ArrowUpDown, FolderKanban, Users, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { getCalendar, type CalendarPerson } from "@/entities/calendar";
import { ScheduleRangeControls, type ScheduleRangeValue } from "@/features/schedule-range";
import { PERSON_SORT_OPTIONS } from "@/shared/lib/person-sort";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { FacetFilter, SingleSelectFilter, type FacetOption } from "@/shared/ui/facet-filter";
import { currentMonthSchedule, TeamCalendar, toIsoDate } from "@/widgets/team-calendar";
import { parseCalendarSort, parseIds, writeIds } from "../model/calendar-params";

/** Proyek berbeda satu orang; proyek PM lain yang disamarkan dihitung satu per penugasan. */
const projectCountOf = (person: CalendarPerson) =>
  new Set(person.bookings.map((b) => (b.masked ? `masked:${b.mandays_id}` : `project:${b.project_id}`))).size;

const byLabel = (a: FacetOption, b: FacetOption) => (a.label ?? a.value).localeCompare(b.label ?? b.value);

export function CalendarTab({ isPentester }: { isPentester: boolean }) {
  const [sp, setSp] = useSearchParams();
  const [schedule, setSchedule] = useState<ScheduleRangeValue>(() => currentMonthSchedule());
  const personIds = useMemo(() => parseIds(sp.get("orang")), [sp]);
  const projectIds = useMemo(() => parseIds(sp.get("proyek")), [sp]);
  const sort = parseCalendarSort(sp.get("urutan"));
  const set = (key: string, value: string) =>
    setSp(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );

  const from = toIsoDate(schedule.range.start);
  const to = toIsoDate(schedule.range.end);
  const calendar = useQuery({
    queryKey: ["calendar", from, to],
    queryFn: () => getCalendar({ from, to }),
  });

  const personOptions = useMemo<FacetOption[]>(
    () =>
      (calendar.data?.people ?? [])
        .map((p) => ({ value: String(p.sys_user_id), label: p.name, count: projectCountOf(p) }))
        .sort(byLabel),
    [calendar.data],
  );
  const projectOptions = useMemo<FacetOption[]>(() => {
    const seen = new Map<number, { name: string; people: number }>();
    for (const person of calendar.data?.people ?? []) {
      const own = new Map<number, string>();
      for (const b of person.bookings) if (!b.masked && b.project_id) own.set(b.project_id, b.project_name);
      for (const [id, name] of own) seen.set(id, { name, people: (seen.get(id)?.people ?? 0) + 1 });
    }
    return [...seen]
      .map(([id, { name, people }]) => ({ value: String(id), label: name, count: people }))
      .sort(byLabel);
  }, [calendar.data]);
  const filters = useMemo(() => ({ personIds, projectIds }), [personIds, projectIds]);
  const isFiltered = personIds.length > 0 || projectIds.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {!isPentester ? (
            <FacetFilter
              title="Pentester"
              icon={<Users />}
              searchable
              options={personOptions}
              selected={personIds.map(String)}
              onChange={(next) => set("orang", writeIds(next.map(Number)))}
              emptyText="No pentesters in this range"
            />
          ) : null}
          <FacetFilter
            title="Project"
            icon={<FolderKanban />}
            searchable
            options={projectOptions}
            selected={projectIds.map(String)}
            onChange={(next) => set("proyek", writeIds(next.map(Number)))}
            emptyText="No projects in this range"
          />
          {/* Pentester hanya melihat jadwalnya sendiri: tidak ada yang perlu diurutkan. */}
          {!isPentester ? (
            <SingleSelectFilter
              title="Sort"
              icon={<ArrowUpDown />}
              options={PERSON_SORT_OPTIONS}
              value={sort}
              alwaysShowValue
              onChange={(next) => set("urutan", next === "name" ? "" : next)}
            />
          ) : null}
          {isFiltered ? (
            <Button
              type="button"
              variant="quiet"
              onClick={() =>
                setSp(
                  (prev) => {
                    const p = new URLSearchParams(prev);
                    p.delete("orang");
                    p.delete("proyek");
                    return p;
                  },
                  { replace: true },
                )
              }
            >
              <X aria-hidden />
              Reset filters
            </Button>
          ) : null}
        </div>
        <ScheduleRangeControls value={schedule} onChange={setSchedule} className="lg:justify-end" />
      </div>

      {calendar.error ? (
        <Alert tone="error" title="The calendar could not be loaded">
          {calendar.error.message}
        </Alert>
      ) : (
        <TeamCalendar
          data={calendar.data}
          isLoading={calendar.isLoading}
          schedule={schedule}
          onScheduleChange={setSchedule}
          filters={filters}
          sort={sort}
        />
      )}
    </div>
  );
}
