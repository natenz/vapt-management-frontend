import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@/entities/project";
import type { User } from "@/entities/user";
import type { ScheduleRangeValue } from "@/features/schedule-range";
import { projectColor } from "@/shared/lib/project-color";
import { ResourceTimeline } from "./resource-timeline";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

type Row = { id: string };

// SVAR menggambar ke kanvas berukuran nyata; di jsdom cukup render sel dan batang tiap task.
vi.mock("@svar-ui/react-gantt", () => ({
  Gantt: (props: {
    tasks: Row[];
    columns: { id: string; cell?: ComponentType<{ row: Row }> }[];
    taskTemplate: ComponentType<{ data: Row }>;
  }) => {
    const Bar = props.taskTemplate;
    return (
      <div data-testid="gantt">
        {props.tasks.map((t) => (
          <div key={t.id} data-row-id={t.id}>
            {props.columns.map((c) => (c.cell ? <c.cell key={c.id} row={t} /> : null))}
            <Bar data={t} />
          </div>
        ))}
      </div>
    );
  },
  Willow: ({ children }: { children: ReactNode }) => <>{children}</>,
  locateTask: () => null,
}));
vi.mock("@svar-ui/react-gantt/all.css", () => ({}));

const user = (id: number, username: string, role: string, name: string): User => ({
  sys_user_id: id,
  username,
  email: `${username}@telkom.co.id`,
  role_id: 1,
  role: { role_id: 1, role_name: role },
  profile: { user_id: id, full_name: name, department: "Offensive Security" },
});

const users: User[] = [
  user(5, "pentester.budi", "pentester", "Budi Santoso"),
  user(6, "pentester.citra", "pentester", "Citra Maharani"),
  user(3, "pm.andi", "project_manager", "Andi PM"),
  user(8, "writer.eka", "technical_writer", "Eka Writer"),
];

const projects = [
  {
    project_id: 101, project_name: "Payment Gateway", start_date: "2026-11-01", end_date: "2026-11-20", pm_id: 3,
    status: { status_name: "Assessment" },
    mandays: [{ mandays_id: 1, pentester_id: 5, start_date: "2026-11-05", end_date: "2026-11-15", allocated_mandays: 10, asset: { asset_name: "API" } }],
    resources: [],
  },
  {
    project_id: 102, project_name: "HRIS Revamp", start_date: "2026-11-10", end_date: "2026-11-30", pm_id: 3,
    status: { status_name: "Scoping" },
    mandays: [{ mandays_id: 2, pentester_id: 5, start_date: "2026-11-16", end_date: "2026-11-25", allocated_mandays: 12, asset: { asset_name: "Web" } }],
    resources: [{ resource_id: 80, user_id: 8, user: { sys_user: { sys_user_id: 8 } } }],
  },
] as unknown as ProjectDetail[];

const schedule: ScheduleRangeValue = {
  granularity: "day",
  range: { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30) },
};

function mount() {
  return render(
    <MemoryRouter>
      <ResourceTimeline
        users={users}
        projects={projects}
        schedule={schedule}
        onScheduleChange={vi.fn()}
        loadMap={{ 5: { mandays: 22 }, 6: { mandays: 3 } }}
      />
    </MemoryRouter>,
  );
}

const rowIds = (kind: "user:" | "") =>
  [...document.querySelectorAll<HTMLElement>("[data-row-id]")].map((r) => r.dataset.rowId!).filter((id) => id.startsWith(kind));
const people = () => rowIds("user:");
const barOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-row-id="${id}"] [data-slot="assignment-timeline-bar"]`)!;

describe("ResourceTimeline: urutan orang dan warna proyek", () => {
  it("orang tampil menurut nama dan tombol Sort menunjukkan urutannya", () => {
    mount();
    expect(people()).toEqual(["user:3", "user:5", "user:6", "user:8"]);
    expect(screen.getByRole("button", { name: "Sort: Name (A–Z)" })).toBeInTheDocument();
  });

  it("Sort mengurutkan orangnya, dan proyek tiap orang ikut di bawahnya", async () => {
    const actor = userEvent.setup();
    mount();
    await actor.click(screen.getByRole("button", { name: /^Sort/ }));
    expect(screen.getAllByRole("menuitemcheckbox").map((i) => i.textContent)).toEqual([
      "Name (A–Z)", "Most projects", "Busiest first", "Most available first",
    ]);
    await actor.click(screen.getByRole("menuitemcheckbox", { name: "Busiest first" }));
    expect(people()).toEqual(["user:5", "user:6", "user:3", "user:8"]);
    // Budi (22 MD) di atas, lalu dua penugasannya.
    expect(rowIds("").slice(0, 3)).toEqual(["user:5", "mandays:101:1", "mandays:102:2"]);
    expect(screen.getByRole("button", { name: "Sort: Busiest first" })).toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: /^Sort/ }));
    await actor.click(screen.getByRole("menuitemcheckbox", { name: "Most available first" }));
    expect(people()).toEqual(["user:3", "user:8", "user:6", "user:5"]);
  });

  it("Reset filters menghapus pencarian tetapi urutannya tetap", async () => {
    const actor = userEvent.setup();
    mount();
    await actor.click(screen.getByRole("button", { name: /^Sort/ }));
    await actor.click(screen.getByRole("menuitemcheckbox", { name: "Busiest first" }));
    await actor.type(screen.getByRole("searchbox", { name: "Search people or projects" }), "Payment");
    expect(people()).toEqual(["user:5", "user:3"]);

    await actor.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getByRole("searchbox", { name: "Search people or projects" })).toHaveValue("");
    expect(people()).toEqual(["user:5", "user:6", "user:3", "user:8"]);
    expect(screen.getByRole("button", { name: "Sort: Busiest first" })).toBeInTheDocument();
  });

  it("baris proyek diwarnai menurut proyek: proyek yang sama satu warna, siapa pun orangnya", () => {
    mount();
    const tint = (id: number) => projectColor(id).tint.split(" ");
    // Payment Gateway (101): penugasan Budi dan PM-nya Andi.
    for (const id of ["mandays:101:1", "pm:101:3"]) for (const c of tint(101)) expect(barOf(id)).toHaveClass(c);
    // HRIS Revamp (102): Budi, PM Andi, dan writer Eka.
    for (const id of ["mandays:102:2", "pm:102:3", "res:102:8"]) for (const c of tint(102)) expect(barOf(id)).toHaveClass(c);
    expect(tint(101)).not.toEqual(tint(102));
  });

  it("warna tidak lagi mengikuti status proyek, yang tetap terbaca di kolom statusnya", () => {
    mount();
    // 101 berstatus Assessment (dulu amber) dan 102 Scoping (dulu cyan).
    expect(barOf("mandays:101:1")).not.toHaveClass("bg-amber-100");
    expect(barOf("mandays:102:2")).not.toHaveClass("bg-cyan-100");
    const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)!;
    expect(within(rowOf("mandays:101:1")).getByText("Assessment")).toBeInTheDocument();
    expect(within(rowOf("mandays:102:2")).getByText("Scoping")).toBeInTheDocument();
  });
});
