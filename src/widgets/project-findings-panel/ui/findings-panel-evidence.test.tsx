import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadEvidence, type Evidence } from "@/entities/finding";
import type { ProjectDetail } from "@/entities/project";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { FindingsPanel } from "./findings-panel";

vi.mock("@/entities/finding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/finding")>()),
  uploadEvidence: vi.fn(),
}));
vi.mock("@/shared/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/api")>()),
  apiBlobRequest: vi.fn(() => Promise.resolve(new Blob(["x"], { type: "image/png" }))),
}));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(uploadEvidence).mockResolvedValue({} as Evidence);
});
afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

const photo = (id: number, uploadedBy: number) =>
  ({ evidence_id: id, file_name: `bukti-${id}.png`, s3_bucket: "local", s3_key: `k${id}`, uploaded_by: uploadedBy }) as Evidence;
// Pentester 5 pemilik temuannya; foto 11 ia unggah sendiri, foto 12 diunggah rekan (pentester 9).
const finding = {
  vulna_id: 1, project_id: 42, asset_id: 8, pentester_id: 5, finding_code: "P42-L-001", custom_title: "Missing Security Headers",
  severity: "Low", status: "open", endpoint: "GET /", description: "x", evidences: [photo(11, 5), photo(12, 9)],
};

async function openEvidence(role: BuiltInRole, sysUserId: number) {
  useSession.setState({ user: sessionUserFor(role, sysUserId) });
  const project: ProjectDetail = {
    project_id: 42, project_name: "Portal pengujian", client_name: "Telkom", total_mandays: 10, projected_mandays: 10, pm_id: 7,
    status: { status_process_id: 1, status_name: "Assessment" },
    assets: [{ assets_id: 8, asset_name: "Portal", asset_type: "web", mandays: 10, project_id: 42 }],
    mandays: [{ mandays_id: 1, asset_id: 8, pentester_id: 5, allocated_mandays: 10 }], resources: [], stages: [],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["findings", 42], [finding]);
  client.setQueryData(["catalog", "approved"], []);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FindingsPanel project={project} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByText("Missing Security Headers"));
  const dialog = screen.getByRole("dialog", { name: "Missing Security Headers" });
  await user.click(within(dialog).getByRole("tab", { name: "Evidence" }));
  return { user, dialog };
}

describe("foto evidence di modal detail temuan", () => {
  it("pentester bisa menambah foto dan menghapus foto yang ia unggah sendiri, bukan foto rekan", async () => {
    const { dialog } = await openEvidence("pentester", 5);
    await within(dialog).findAllByRole("img");
    expect(within(dialog).getByRole("button", { name: "Add photo" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Remove photo bukti-11.png" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Remove photo bukti-12.png" })).not.toBeInTheDocument();
  });

  it("foto yang dipilih diunggah ke temuan yang sedang dibuka", async () => {
    const { dialog } = await openEvidence("pentester", 5);
    const file = new File([new Uint8Array(2048)], "baru.png", { type: "image/png" });
    fireEvent.change(within(dialog).getByLabelText("Add evidence photos"), { target: { files: [file] } });
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledWith(1, file));
  });

  it("Tech Lead menghapus foto siapa pun tapi tidak menambah", async () => {
    const { dialog } = await openEvidence("tech_lead", 2);
    await within(dialog).findAllByRole("img");
    expect(within(dialog).getAllByRole("button", { name: /^Remove photo / })).toHaveLength(2);
    expect(within(dialog).queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
  });

  it("PM hanya melihat foto, dengan keterangan", async () => {
    const { dialog } = await openEvidence("project_manager", 7);
    await within(dialog).findAllByRole("img");
    expect(within(dialog).queryByRole("button", { name: /^Remove photo / })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
    expect(within(dialog).getByText("View only. Photos are added by the pentester on the finding.")).toBeInTheDocument();
  });
});
