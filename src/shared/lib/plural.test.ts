import { describe, expect, it } from "vitest";
import { plural } from "./plural";

describe("plural", () => {
  it("memakai bentuk tunggal hanya untuk angka 1", () => {
    expect(plural(1, "project")).toBe("1 project");
    expect(plural(0, "project")).toBe("0 projects");
    expect(plural(2, "finding")).toBe("2 findings");
  });

  it("menerima bentuk jamak tak beraturan", () => {
    expect(plural(1, "person", "people")).toBe("1 person");
    expect(plural(3, "person", "people")).toBe("3 people");
  });
});
