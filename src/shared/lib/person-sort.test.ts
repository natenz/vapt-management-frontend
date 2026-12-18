import { describe, expect, it } from "vitest";
import {
  DEFAULT_PERSON_SORT,
  PERSON_SORT_OPTIONS,
  isPersonSortKey,
  sortPeople,
  type PersonSortMetrics,
} from "./person-sort";

const people: PersonSortMetrics[] = [
  { name: "Citra", projects: 2, load: 10 },
  { name: "Budi", projects: 4, load: 5 },
  { name: "Aldi", projects: 4, load: 12 },
  { name: "Dimas", projects: 0, load: 0 },
];
const order = (key: Parameters<typeof sortPeople>[1]) => sortPeople(people, key, (p) => p).map((p) => p.name);

describe("sortPeople", () => {
  it("mengurutkan nama dari A ke Z", () => {
    expect(order("name")).toEqual(["Aldi", "Budi", "Citra", "Dimas"]);
  });

  it("proyek terbanyak dulu, yang sama jumlahnya menurut nama", () => {
    expect(order("projects")).toEqual(["Aldi", "Budi", "Citra", "Dimas"]);
    const swapped = [{ name: "Zed", projects: 3, load: 0 }, { name: "Amir", projects: 1, load: 0 }, { name: "Bayu", projects: 3, load: 0 }];
    expect(sortPeople(swapped, "projects", (p) => p).map((p) => p.name)).toEqual(["Bayu", "Zed", "Amir"]);
  });

  it("yang paling sibuk dulu, lalu menurut nama bila sama", () => {
    expect(order("busy")).toEqual(["Aldi", "Citra", "Budi", "Dimas"]);
    const tied = [{ name: "Zed", projects: 0, load: 4 }, { name: "Amir", projects: 0, load: 4 }];
    expect(sortPeople(tied, "busy", (p) => p).map((p) => p.name)).toEqual(["Amir", "Zed"]);
  });

  it("yang paling lowong dulu, lalu menurut nama bila sama", () => {
    expect(order("free")).toEqual(["Dimas", "Budi", "Citra", "Aldi"]);
    const tied = [{ name: "Zed", projects: 0, load: 4 }, { name: "Amir", projects: 0, load: 4 }];
    expect(sortPeople(tied, "free", (p) => p).map((p) => p.name)).toEqual(["Amir", "Zed"]);
  });

  it("tidak mengubah daftar aslinya", () => {
    const before = people.map((p) => p.name);
    sortPeople(people, "busy", (p) => p);
    expect(people.map((p) => p.name)).toEqual(before);
  });

  it("membaca ukuran dari benda apa pun lewat fungsi pengukur", () => {
    const rows = [{ user: "b", n: 1 }, { user: "a", n: 1 }];
    expect(sortPeople(rows, "name", (r) => ({ name: r.user, projects: r.n, load: 0 })).map((r) => r.user)).toEqual(["a", "b"]);
  });

  it("nama tidak peka huruf besar dan kecil", () => {
    const mixed = [{ name: "budi", projects: 0, load: 0 }, { name: "Aldi", projects: 0, load: 0 }, { name: "Citra", projects: 0, load: 0 }];
    expect(sortPeople(mixed, "name", (p) => p).map((p) => p.name)).toEqual(["Aldi", "budi", "Citra"]);
  });
});

describe("pilihan urutan", () => {
  it("memuat empat pilihan dan nama sebagai bawaan", () => {
    expect(PERSON_SORT_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ["name", "Name (A–Z)"],
      ["projects", "Most projects"],
      ["busy", "Busiest first"],
      ["free", "Most available first"],
    ]);
    expect(DEFAULT_PERSON_SORT).toBe("name");
  });

  it("mengenali kunci yang sah saja", () => {
    expect(isPersonSortKey("busy")).toBe(true);
    expect(isPersonSortKey("start")).toBe(false);
    expect(isPersonSortKey(null)).toBe(false);
    expect(isPersonSortKey(undefined)).toBe(false);
  });
});
