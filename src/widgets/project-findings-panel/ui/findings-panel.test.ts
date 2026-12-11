import { describe, expect, it } from "vitest";
import type { Finding } from "@/entities/finding";
import { accessFor } from "@/shared/testing/default-access";
import { allowedFindingStatuses } from "./findings-panel";

const f = (status: string) => ({ status }) as Finding;
const ALL = ["open", "closed", "closed_with_note"];

// Mirror BE: hanya pentester dan technical writer yang boleh mengubah status temuan, dan hanya di tahap yang terbuka.
describe("allowedFindingStatuses", () => {
  it("pentester dan technical writer bisa pilih ketiga status saat tahap terbuka", () => {
    expect(allowedFindingStatuses(f("open"), "Assessment", accessFor("pentester"))).toEqual(ALL);
    expect(allowedFindingStatuses(f("open"), "Retesting", accessFor("pentester"))).toEqual(ALL);
    expect(allowedFindingStatuses(f("open"), "Initial Report", accessFor("technical_writer"))).toEqual(ALL);
    expect(allowedFindingStatuses(f("open"), "Final Report Drafting", accessFor("technical_writer"))).toEqual(ALL);
  });
  it("PM, Tech Lead, dan superadmin hanya melihat, tidak bisa mengubah", () => {
    for (const role of ["project_manager", "tech_lead", "super_admin"] as const) {
      expect(allowedFindingStatuses(f("open"), "Retesting", accessFor(role))).toEqual(["open"]);
    }
  });
  it("terkunci saat Remediasi, Final Presentation, dan Done", () => {
    for (const st of ["Remediasi", "Final Presentation", "Done"]) {
      expect(allowedFindingStatuses(f("closed"), st, accessFor("pentester"))).toEqual(["closed"]);
      expect(allowedFindingStatuses(f("open"), st, accessFor("technical_writer"))).toEqual(["open"]);
    }
  });
});
