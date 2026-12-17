import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateProjectStages, type ProjectDetail } from "@/entities/project";
import { ProjectGanttSection } from "./project-gantt-section";

vi.mock("@/entities/project", async (load) => ({ ...await load<typeof import("@/entities/project")>(), updateProjectStages: vi.fn() }));
// Gantt tiruan: tombol "geser bar" meniru orang yang menyeret bar pertama.
vi.mock("@/shared/ui/gantt", () => ({
  Gantt: ({ holidays, items, onItemChange }: {
    holidays: string[];
    items: { id: string; barClassName: string; startsAt: string; endsAt: string }[];
    onItemChange: (id: string, startsAt: string, endsAt: string) => void;
  }) => (
    <div data-testid="calendar" data-holidays={holidays.join()} data-color={items[0]?.barClassName} data-first={`${items[0]?.startsAt}/${items[0]?.endsAt}`}>
      <button type="button" onClick={() => onItemChange(items[0]!.id, "2026-12-02", "2026-12-11")}>geser bar</button>
    </div>
  ),
}));

const project: ProjectDetail = {
  project_id: 9, project_name: "Uji jadwal", client_name: "Client", pm_id: 1, total_mandays: 10,
  projected_mandays: 10, start_date: "2026-12-01", end_date: "2026-12-31", schedule_holidays: ["2026-12-25"],
  status: { status_process_id: 2, status_name: "Scoping" }, mandays: [], resources: [], assets: [],
  stages: [{ stage_id: 1, project_id: 9, sort_order: 1, stage_name: "Scoping", owner: "Telkom", start_date: "2026-12-01", end_date: "2026-12-10" }],
};

const stage = (start_date: string, end_date: string) => [expect.objectContaining({ stage_id: 1, start_date, end_date })];

function show(canEdit = true) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(<QueryClientProvider client={qc}><ProjectGanttSection project={project} canEdit={canEdit} /></QueryClientProvider>);
  return invalidate;
}

const openPopup = (button: string, title: string) => {
  fireEvent.click(screen.getByRole("button", { name: button }));
  return screen.getByRole("dialog", { name: title });
};

const addRange = (dialog: HTMLElement) => {
  fireEvent.change(within(dialog).getByLabelText("Holiday start"), { target: { value: "2026-12-23" } });
  fireEvent.change(within(dialog).getByLabelText("Until (optional)"), { target: { value: "2026-12-24" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Add to list" }));
};

describe("Kalender timeline proyek", () => {
  beforeEach(() => {
    vi.mocked(updateProjectStages).mockReset().mockResolvedValue([]);
  });

  it("libur tambahan diisi di popup lalu langsung disimpan bersama stage", async () => {
    const invalidate = show();
    expect(screen.getByTestId("calendar")).toHaveAttribute("data-color", expect.stringContaining("bg-cyan"));
    expect(screen.queryByLabelText("Holiday start")).not.toBeInTheDocument();

    const dialog = openPopup("Extra holidays (1)", "Extra holidays");
    addRange(dialog);
    // Belum disimpan: timeline masih memakai libur yang lama.
    expect(screen.getByTestId("calendar")).toHaveAttribute("data-holidays", "2026-12-25");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save holidays" }));

    await waitFor(() => expect(updateProjectStages).toHaveBeenCalledWith(9, stage("2026-12-01", "2026-12-10"), ["2026-12-23", "2026-12-24", "2026-12-25"]));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["project", 9] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("Cancel di popup libur membuang perubahannya", () => {
    show();
    let dialog = openPopup("Extra holidays (1)", "Extra holidays");
    addRange(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    dialog = openPopup("Extra holidays (1)", "Extra holidays");
    expect(within(within(dialog).getByRole("list", { name: "Extra holiday dates" })).getAllByRole("listitem")).toHaveLength(1);
    expect(updateProjectStages).not.toHaveBeenCalled();
  });

  it("tanggal tahap diubah lewat popup", async () => {
    show();
    expect(screen.queryByLabelText("End Scoping")).not.toBeInTheDocument();
    const dialog = openPopup("Set stage dates", "Set stage dates");
    fireEvent.change(within(dialog).getByLabelText("End Scoping"), { target: { value: "2026-12-12" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save dates" }));
    await waitFor(() => expect(updateProjectStages).toHaveBeenCalledWith(9, stage("2026-12-01", "2026-12-12"), ["2026-12-25"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("gagal menyimpan dari popup: pesannya tampil di popup yang tetap terbuka, lalu hilang sesudah Cancel", async () => {
    vi.mocked(updateProjectStages).mockRejectedValue(new Error("The stage overlaps a holiday."));
    show();
    const dialog = openPopup("Set stage dates", "Set stage dates");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save dates" }));
    expect(await within(dialog).findByText("The stage overlaps a holiday.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("The stage overlaps a holiday.")).not.toBeInTheDocument();
  });

  it("geseran bar disimpan lewat Save schedule; selama belum disimpan tombol popup mati", async () => {
    show();
    expect(screen.getByRole("button", { name: "Save schedule" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "geser bar" }));
    expect(screen.getByRole("button", { name: "Extra holidays (1)" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Set stage dates" })).toBeDisabled();
    expect(screen.getByText("Save or undo the timeline changes first.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByTestId("calendar")).toHaveAttribute("data-first", "2026-12-01/2026-12-10");
    expect(screen.getByRole("button", { name: "Set stage dates" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "geser bar" }));
    fireEvent.click(screen.getByRole("button", { name: "Save schedule" }));
    await waitFor(() => expect(updateProjectStages).toHaveBeenCalledWith(9, stage("2026-12-02", "2026-12-11"), ["2026-12-25"]));
  });

  it("menampilkan libur tersimpan pada mode baca tanpa pengaturan PM", () => {
    show(false);
    expect(screen.getByTestId("calendar")).toHaveAttribute("data-holidays", "2026-12-25");
    expect(screen.queryByRole("button", { name: /Extra holidays|Set stage dates|Save schedule/ })).not.toBeInTheDocument();
  });
});
