import { describe, expect, it } from "vitest";
import { toCreateProjectInput } from "./to-create-input";

const base = {
  project_name: "HRIS", client_name: "Client", project_code: "skd", start_date: "2026-12-01", end_date: "2026-12-31",
  pm_id: "3", resource_user_ids: [4, 5], projected_mandays: "", test_method: "black_box" as const, scope_notes: "", rules_of_engagement: "",
};

describe("toCreateProjectInput", () => {
  it("memetakan isian inti dan memakai Black Box bila metode tidak diubah", () => {
    expect(toCreateProjectInput(base)).toEqual({
      project_name: "HRIS", client_name: "Client", project_code: "SKD", start_date: "2026-12-01", end_date: "2026-12-31",
      pm_id: 3, projected_mandays: 0, test_method: "black_box", scope_notes: "", rules_of_engagement: "",
      assets: [], resource_user_ids: [4, 5],
    });
  });

  it("membawa metode, batasan, dan RoE yang dirapikan spasinya", () => {
    const out = toCreateProjectInput({ ...base, test_method: "grey_box", scope_notes: "  Hanya staging \n", rules_of_engagement: "\nSurat izin No. 12  " });
    expect(out).toEqual(expect.objectContaining({ test_method: "grey_box", scope_notes: "Hanya staging", rules_of_engagement: "Surat izin No. 12" }));
  });

  it("mengubah mandays proyeksi menjadi angka", () => {
    expect(toCreateProjectInput({ ...base, projected_mandays: "12.5" }).projected_mandays).toBe(12.5);
  });
});
