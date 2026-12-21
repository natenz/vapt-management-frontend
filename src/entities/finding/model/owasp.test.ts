import { describe, expect, it } from "vitest";
import { owaspLabel, owaspOptions, suggestOwasp } from "./owasp";

describe("daftar OWASP per jenis asset", () => {
  it("web memakai 2025, API memakai API Security 2023, mobile dan network tidak punya", () => {
    expect(owaspOptions("web")[0]).toEqual(["A01:2025", "Broken Access Control"]);
    expect(owaspOptions("api")).toHaveLength(10);
    expect(owaspOptions("mobile")).toEqual([]);
    expect(owaspOptions("network")).toEqual([]);
  });

  it("menuliskan kode beserta namanya", () => {
    expect(owaspLabel("A05:2025")).toBe("A05:2025 - Injection");
    expect(owaspLabel("")).toBe("");
  });

  it("menyarankan kategori dari CWE, dan diam bila tidak yakin", () => {
    expect(suggestOwasp("web", "CWE-89")).toBe("A05:2025");
    expect(suggestOwasp("web", "CWE-502, CWE-79")).toBe("A08:2025");
    expect(suggestOwasp("api", "CWE-639")).toBe("API1:2023");
    expect(suggestOwasp("api", "CWE-89")).toBe("");
    expect(suggestOwasp("mobile", "CWE-89")).toBe("");
    expect(suggestOwasp("web", "teks lain")).toBe("");
  });
});
