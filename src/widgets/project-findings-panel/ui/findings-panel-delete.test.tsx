import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteFinding, listFindings, type Finding } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { ApiError } from "@/shared/api";
import { sessionUserFor } from "@/shared/testing/default-access";
import { pickOnlyRowAction } from "@/shared/testing/row-actions";
import { FindingsPanel } from "./findings-panel";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  deleteFinding: vi.fn(),
  listFindings: vi.fn(),
}));

const finding = {
  vulna_id: 123, project_id: 42, asset_id: 8, pentester_id: 5, finding_code: "SKD-H-001",
  custom_title: "SQL Injection on login form", severity: "High", status: "open",
} as Finding;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFindings).mockResolvedValue([finding]);
  vi.mocked(deleteFinding).mockResolvedValue(undefined as Awaited<ReturnType<typeof deleteFinding>>);
});
afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

async function openDeletePopup() {
  useSession.setState({ user: sessionUserFor("tech_lead", 2) });
  const project: ProjectDetail = {
    project_id: 42, project_name: "Portal pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    status: { status_process_id: 1, status_name: "Assessment" },
    assets: [{ assets_id: 8, asset_name: "Portal", asset_type: "web", mandays: 10, project_id: 42 }],
    mandays: [], resources: [], stages: [],
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const person = userEvent.setup();
  await pickOnlyRowAction("Delete");
  return { person, popup: await screen.findByRole("dialog", { name: "Delete finding?" }) };
}

describe("hapus temuan lewat popup konfirmasi", () => {
  it("popup menunjukkan temuan yang akan dihapus, belum menghapus apa pun", async () => {
    const { popup } = await openDeletePopup();
    expect(within(popup).getByText("SQL Injection on login form")).toBeInTheDocument();
    expect(within(popup).getByText("SKD-H-001")).toBeInTheDocument();
    expect(within(popup).getByText("High")).toBeInTheDocument();
    expect(within(popup).getByText(/evidence photos will be deleted\. This cannot be undone\./)).toBeInTheDocument();
    expect(deleteFinding).not.toHaveBeenCalled();
  });

  it("Cancel menutup popup tanpa menghapus", async () => {
    const { person, popup } = await openDeletePopup();
    await person.click(within(popup).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Delete finding?" })).not.toBeInTheDocument());
    expect(deleteFinding).not.toHaveBeenCalled();
  });

  it("Delete finding menghapus temuan itu lalu menutup popup", async () => {
    const { person, popup } = await openDeletePopup();
    await person.click(within(popup).getByRole("button", { name: "Delete finding" }));
    await waitFor(() => expect(deleteFinding).toHaveBeenCalledWith(123));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Delete finding?" })).not.toBeInTheDocument());
  });

  it("hapus dari detail menutup popup dan juga modal detailnya", async () => {
    const { person, popup } = await openDeletePopup();
    await person.click(within(popup).getByRole("button", { name: "Cancel" }));
    await person.click(screen.getByText("SQL Injection on login form"));
    await person.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await person.click(within(await screen.findByRole("dialog", { name: "Delete finding?" })).getByRole("button", { name: "Delete finding" }));
    await waitFor(() => expect(deleteFinding).toHaveBeenCalledWith(123));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("kalau server menolak, popup tetap terbuka dan menampilkan alasannya", async () => {
    vi.mocked(deleteFinding).mockRejectedValue(new ApiError("action not allowed while project status is Analysis", 409));
    const { person, popup } = await openDeletePopup();
    await person.click(within(popup).getByRole("button", { name: "Delete finding" }));
    expect(await within(popup).findByText("action not allowed while project status is Analysis")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Delete finding?" })).toBeInTheDocument();
  });
});
