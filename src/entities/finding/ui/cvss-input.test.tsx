import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { CvssInput } from "./cvss-input";

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N"; // 8.1 High
const V40 = "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:P/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N";

function Harness({ vector = "", score = "", severity, legacyText, disabled, scoreError }: {
  vector?: string; score?: string; severity?: string; legacyText?: string | null; disabled?: boolean; scoreError?: string;
}) {
  const [v, setV] = useState(vector);
  const [s, setS] = useState(score);
  return (
    <>
      <CvssInput vector={v} score={s} onVectorChange={setV} onScoreChange={setS} severity={severity} legacyText={legacyText} disabled={disabled} scoreError={scoreError} />
      <output data-testid="state">{JSON.stringify({ vector: v, score: s })}</output>
    </>
  );
}
const state = () => JSON.parse(screen.getByTestId("state").textContent ?? "{}") as { vector: string; score: string };
const vectorInput = () => screen.getByLabelText("CVSS");
const openCalculator = () => userEvent.click(screen.getByRole("button", { name: "Calculator" }));
const select = (name: string) => screen.getByLabelText(name) as HTMLSelectElement;
const choice = (metric: string, value: string) => within(screen.getByRole("group", { name: metric })).getByRole("button", { name: value });
const pick = (metric: string, value: string) => userEvent.click(choice(metric, value));

afterEach(cleanup);

describe("CvssInput: vektor v3.x", () => {
  it("menampilkan skor dan rating hasil hitungan, tanpa kolom skor manual", () => {
    render(<Harness vector={V31} />);
    expect(screen.getByText(/Score 8\.1 · High/)).toBeInTheDocument();
    expect(screen.queryByLabelText("CVSS score")).not.toBeInTheDocument();
  });

  it("vektor yang ditempel dengan spasi dan baris baru tetap terbaca", () => {
    render(<Harness />);
    fireEvent.change(vectorInput(), { target: { value: " CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N\n" } });
    expect(screen.getByText(/Score 8\.1 · High/)).toBeInTheDocument();
  });

  it("nilai 0 ditampilkan sebagai skor 0.0 dengan rating None", () => {
    render(<Harness vector="CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N" />);
    expect(screen.getByText(/Score 0\.0 · None/)).toBeInTheDocument();
  });
});

describe("CvssInput: kalkulator 4.0 (isian baru)", () => {
  it("tertutup di awal, dibuka dengan tombol Calculator, lalu 11 pilihan membangun vektor v4.0 dan skornya", async () => {
    render(<Harness />);
    const toggle = screen.getByRole("button", { name: "Calculator" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "CVSS 4.0 Calculator" })).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "CVSS 4.0 Calculator" })).toBeInTheDocument();

    const picks: [string, string][] = [
      ["Attack Vector (AV)", "Network"], ["Attack Complexity (AC)", "Low"], ["Attack Requirements (AT)", "None"],
      ["Privileges Required (PR)", "Low"], ["User Interaction (UI)", "Passive"],
      ["Vulnerable System Confidentiality (VC)", "None"], ["Vulnerable System Integrity (VI)", "Low"], ["Vulnerable System Availability (VA)", "None"],
      ["Subsequent System Confidentiality (SC)", "None"], ["Subsequent System Integrity (SI)", "None"],
    ];
    for (const [metric, value] of picks) {
      await pick(metric, value);
      expect(state().vector).toBe(""); // belum lengkap: vektor tidak ditulis
    }
    await pick("Subsequent System Availability (SA)", "None");
    expect(state().vector).toBe(V40);
    expect(screen.getByText(/Score 5\.1 · Medium/)).toBeInTheDocument();
  }, 20_000);

  it("pilihan yang belum lengkap tidak menghapus apa pun yang sudah diketik", async () => {
    render(<Harness score="7,5" />);
    await openCalculator();
    await pick("Attack Vector (AV)", "Network");
    expect(state()).toEqual({ vector: "", score: "7,5" });
    expect(choice("Attack Vector (AV)", "Network")).toHaveAttribute("aria-pressed", "true");
    await pick("Attack Vector (AV)", "Local");
    expect(choice("Attack Vector (AV)", "Local")).toHaveAttribute("aria-pressed", "true");
    expect(choice("Attack Vector (AV)", "Network")).toHaveAttribute("aria-pressed", "false");
  });

  it("mengubah satu pilihan hanya mengganti metrik itu, metrik tambahan ikut terjaga", async () => {
    render(<Harness vector={`${V40}/E:P`} />);
    await openCalculator();
    await pick("Attack Vector (AV)", "Adjacent");
    expect(state().vector).toBe(`${V40.replace("AV:N", "AV:A")}/E:P`);
  });

  it("menjelaskan arti pilihan", async () => {
    render(<Harness />);
    await openCalculator();
    await pick("Attack Requirements (AT)", "Present");
    expect(screen.getByText(/Attack Requirements, Present:/)).toBeInTheDocument();
  });
});

describe("CvssInput: kalkulator 3.x (temuan lama)", () => {
  it("mengikuti vektor yang diketik, dan mengubah satu pilihan hanya mengganti metrik itu (metrik opsional ikut terjaga)", async () => {
    render(<Harness vector={`${V31}/E:P`} />);
    await openCalculator();
    expect(select("Attack Vector (AV)").value).toBe("N");
    expect(select("Confidentiality (C)").value).toBe("H");
    expect(select("Availability (A)").value).toBe("N");
    await userEvent.selectOptions(select("Attack Vector (AV)"), "A");
    expect(state().vector).toBe("CVSS:3.1/AV:A/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N/E:P");
    fireEvent.change(vectorInput(), { target: { value: "CVSS:3.1/AV:P/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N" } });
    expect(select("Attack Vector (AV)").value).toBe("P");
    expect(screen.getByText(/Score 1\.6 · Low/)).toBeInTheDocument();
  });

  it("menjaga versi 3.0 saat satu metrik diganti", async () => {
    render(<Harness vector="CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" />);
    await openCalculator();
    await userEvent.selectOptions(select("Scope (S)"), "C");
    expect(state().vector).toBe("CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H");
  });
});

describe("CvssInput: vektor v4.0", () => {
  it("skornya dihitung dari vektor, tanpa kolom skor manual", () => {
    render(<Harness vector={V40} />);
    expect(screen.getByText(/Score 5\.1 · Medium/)).toBeInTheDocument();
    expect(screen.queryByLabelText("CVSS score")).not.toBeInTheDocument();
  });

  it("vektor yang ditempel tanpa skor langsung punya skor", () => {
    render(<Harness />);
    fireEvent.change(vectorInput(), { target: { value: "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N" } });
    expect(screen.getByText(/Score 9\.3 · Critical/)).toBeInTheDocument();
  });
});

describe("CvssInput: tanpa vektor dan vektor rusak", () => {
  it("tanpa vektor ada kolom skor manual opsional dengan pratinjau rating", () => {
    render(<Harness score="7,5" />);
    expect(screen.getByLabelText("CVSS score")).toHaveValue("7,5");
    expect(screen.getByText(/Score 7\.5 · High/)).toBeInTheDocument();
  });

  it("vektor terpotong menyebut metrik yang kurang, menyembunyikan skor manual, dan mengunci kalkulator", async () => {
    render(<Harness vector="CVSS:3.1/AV:N" />);
    expect(screen.getByText(/Missing base metrics: AC/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("CVSS score")).not.toBeInTheDocument();
    await openCalculator();
    expect(select("Attack Vector (AV)")).toBeDisabled();
    expect(screen.getByText(/fix or clear/i)).toBeInTheDocument();
  });

  it("mengosongkan vektor mengembalikan kolom skor manual", () => {
    render(<Harness vector={V31} />);
    fireEvent.change(vectorInput(), { target: { value: "" } });
    expect(screen.getByLabelText("CVSS score")).toBeInTheDocument();
    expect(state().vector).toBe("");
  });
});

describe("CvssInput: peringatan severity (tidak memblokir)", () => {
  it.each([
    ["8.1 High lawan Critical", V31, "", "Critical", true],
    ["8.1 High lawan High", V31, "", "High", false],
    ["tanpa severity", V31, "", "", false],
    ["skor manual 9.5 lawan Low", "", "9,5", "Low", true],
    ["skor manual 0 lawan Informational", "", "0", "Informational", false],
    ["tanpa skor", "", "", "High", false],
  ])("%s", (_name, vector, score, severity, warns) => {
    render(<Harness vector={vector} score={score} severity={severity} />);
    expect(screen.queryByText(/does not match severity/i) !== null).toBe(warns);
  });

  it("menyebut skor, rating, dan severity yang dipilih", () => {
    render(<Harness vector={V31} severity="Critical" />);
    const warning = screen.getByText(/does not match severity/i);
    expect(warning).toHaveTextContent("8.1");
    expect(warning).toHaveTextContent("High");
    expect(warning).toHaveTextContent("Critical");
  });
});

describe("CvssInput: isian lama dan status", () => {
  it("menampilkan teks lama yang tidak bisa dibaca sebagai petunjuk baca-saja", () => {
    render(<Harness score="10" legacyText="10.0 — CVSS:3.1/AV:N" />);
    expect(screen.getByText("10.0 — CVSS:3.1/AV:N")).toBeInTheDocument();
  });

  it("tidak mengulang teks lama yang hanya berupa angka, atau bila sudah ada vektor", () => {
    const { unmount } = render(<Harness score="4.8" legacyText="4.8" />);
    expect(screen.queryByText(/Old entry/i)).not.toBeInTheDocument();
    unmount();
    render(<Harness vector={V31} legacyText={`8.1 — ${V31}`} />);
    expect(screen.queryByText(/Old entry/i)).not.toBeInTheDocument();
  });

  it("menampilkan error dari form pada kolom skor", () => {
    render(<Harness score="abc" scoreError="Enter a score from 0 to 10, e.g. 7.5." />);
    expect(screen.getByText(/Enter a score from 0 to 10/)).toBeInTheDocument();
  });

  it("disabled mematikan semua kontrol", async () => {
    render(<Harness vector={V31} disabled />);
    expect(vectorInput()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Calculator" })).toBeDisabled();
  });

  it("kolom vektor tidak memotong tempelan panjang (vektor v4.0 dari NVD bisa 200 karakter)", () => {
    const long = `${V40}/E:X/CR:X/IR:X/AR:X/MAV:X/MAC:X/MAT:X/MPR:X/MUI:X/MVC:X/MVI:X/MVA:X/MSC:X/MSI:X/MSA:X/S:X/AU:X/R:X/V:X/RE:X/U:X`;
    render(<Harness />);
    fireEvent.change(vectorInput(), { target: { value: long } });
    expect(state().vector).toBe(long);
    expect(vectorInput()).not.toHaveAttribute("maxlength");
  });
});
