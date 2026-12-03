import { describe, expect, it } from "vitest";
import { z } from "zod";
import { refineCvss } from "./refine";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

const schema = z.object({ cvss_vector: z.string(), cvss_base_score: z.string() }).superRefine(refineCvss);
const issues = (cvss_vector: string, cvss_base_score = "") => {
  const r = schema.safeParse({ cvss_vector, cvss_base_score });
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};

describe("refineCvss", () => {
  it("lolos untuk kosong, skor manual, v3.x, dan v4.0 dengan skor", () => {
    expect(issues("")).toEqual([]);
    expect(issues("", "7,5")).toEqual([]);
    expect(issues(V31)).toEqual([]);
    expect(issues(V31, "isian lama yang sudah tidak terpakai")).toEqual([]);
    expect(issues(V40, "5.1")).toEqual([]);
  });

  it("vektor rusak dilaporkan di field vektor dengan pesan metriknya", () => {
    const [issue] = issues("CVSS:3.1/AV:N");
    expect(issue?.path).toBe("cvss_vector");
    expect(issue?.message).toContain("AC");
  });

  it("v4.0 tanpa skor dilaporkan di field skor", () => {
    const [issue] = issues(V40, "");
    expect(issue?.path).toBe("cvss_base_score");
    expect(issue?.message).toContain("4.0");
  });

  it("skor manual yang salah dilaporkan di field skor", () => {
    expect(issues("", "abc")[0]?.path).toBe("cvss_base_score");
    expect(issues("", "10.5")[0]?.path).toBe("cvss_base_score");
  });
});
