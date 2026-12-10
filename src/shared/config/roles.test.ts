import { describe, expect, it } from "vitest";
import { navFor } from "./roles";

const labels = (role: string) => navFor(role).map((i) => i.label);

describe("navFor: menu Kalender", () => {
  it("muncul untuk tech lead, PM, dan pentester, tepat setelah Resource bila ada", () => {
    for (const role of ["tech_lead", "project_manager", "pentester"]) {
      expect(labels(role), role).toContain("Calendar");
    }
    const tl = labels("tech_lead");
    expect(tl.indexOf("Calendar")).toBe(tl.indexOf("Resource") + 1);
    expect(navFor("pentester").find((i) => i.label === "Calendar")?.to).toBe("/calendar");
  });

  it("tidak muncul untuk technical writer", () => {
    expect(labels("technical_writer")).not.toContain("Calendar");
  });
});

describe("navFor: Super Admin", () => {
  it("hanya mengurus user dan hak akses", () => {
    expect(labels("super_admin")).toEqual(["Dashboard", "Manage Users", "Role Permissions", "My Account"]);
  });

  it("menu role lain tidak ikut hilang", () => {
    expect(labels("tech_lead")).toEqual(["Dashboard", "Projects", "Resource", "Calendar", "Catalog", "My Account"]);
    expect(labels("project_manager")).toEqual(["Dashboard", "Projects", "Calendar", "Reports", "Catalog", "My Account"]);
    expect(labels("pentester")).toEqual(["Dashboard", "Projects", "Calendar", "Catalog", "My Account"]);
    expect(labels("technical_writer")).toEqual(["Dashboard", "Projects", "Reports", "Catalog", "My Account"]);
  });
});
