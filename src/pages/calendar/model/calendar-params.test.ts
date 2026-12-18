import { describe, expect, it } from "vitest";
import { parseCalendarSort, parseIds, writeIds } from "./calendar-params";

describe("parseIds", () => {
  it("membaca daftar id dipisah koma, dan satu id dari alamat lama", () => {
    expect(parseIds("5,6")).toEqual([5, 6]);
    expect(parseIds("6")).toEqual([6]);
  });

  it("kosong bila tidak ada isinya", () => {
    expect(parseIds(null)).toEqual([]);
    expect(parseIds("")).toEqual([]);
  });

  it("membuang yang bukan id yang sah, dan yang dobel", () => {
    expect(parseIds("a,6,-1,6,0, 7 ,1.5")).toEqual([6, 7]);
  });
});

describe("writeIds", () => {
  it("menyambung dengan koma, dan kosong bila tak ada pilihan", () => {
    expect(writeIds([4, 3])).toBe("4,3");
    expect(writeIds([])).toBe("");
  });
});

describe("parseCalendarSort", () => {
  it("memakai kunci yang dikenal, selain itu menurut nama", () => {
    expect(parseCalendarSort("busy")).toBe("busy");
    expect(parseCalendarSort("projects")).toBe("projects");
    expect(parseCalendarSort("free")).toBe("free");
    expect(parseCalendarSort("asal")).toBe("name");
    expect(parseCalendarSort(null)).toBe("name");
  });
});
