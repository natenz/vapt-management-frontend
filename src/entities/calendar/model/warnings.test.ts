import { describe, expect, it } from "vitest";
import { warningShort, warningText } from "./warnings";

describe("warningText", () => {
  it("menyebut proyek lain dan tanggalnya", () => {
    expect(warningText({ code: "other_project", dates: ["2026-12-03", "2026-12-04"], project_name: "VAPT HRIS" })).toBe(
      "Conflicts with VAPT HRIS on 3 Dec 2026, 4 Dec 2026",
    );
  });

  it("menyamarkan proyek yang tidak boleh dilihat", () => {
    expect(warningText({ code: "other_project", dates: ["2026-12-03"], project_name: "" })).toBe(
      "Conflicts with another project on 3 Dec 2026",
    );
  });

  it("menjelaskan kelebihan MD", () => {
    expect(warningText({ code: "exceeds_workdays", message: "5 MD is more than 4 effective working days" })).toBe(
      "5 MD is more than 4 effective working days",
    );
  });

  it("meringkas kode untuk badge", () => {
    expect(warningShort("other_project")).toBe("Another project");
    expect(warningShort("exceeds_workdays")).toBe("MD > working days");
    expect(warningShort("other")).toBe("other");
  });
});
