import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CvssDetails } from "./cvss-details";
import type { Finding } from "../model/types";

afterEach(cleanup);

const V31 = "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N";
const f = (extra: Partial<Finding>) => ({ vulna_id: 1, ...extra }) as Finding;
const metrics = [
  { name: "Attack Vector (AV)", value: "Network (N)", description: "Bisa dieksploitasi dari jarak jauh lewat jaringan." },
  { name: "Attack Complexity (AC)", value: "Low (L)", description: "Tidak butuh kondisi khusus." },
];

describe("CvssDetails", () => {
  it("menampilkan versi, skor, rating, vector, dan tabel penjelasan metrik", () => {
    render(<CvssDetails finding={f({ cvss_version: "3.1", cvss_base_score: 8.1, cvss_rating: "High", cvss_vector: V31, cvss_metrics: metrics })} />);
    const region = screen.getByRole("region", { name: "CVSS" });
    expect(within(region).getByText("CVSS v3.1")).toBeInTheDocument();
    expect(within(region).getByText("8.1 (High)")).toBeInTheDocument();
    expect(within(region).getByText(V31)).toBeInTheDocument();
    const rows = within(region).getAllByRole("row");
    expect(rows).toHaveLength(3); // judul kolom + 2 metrik
    expect(within(rows[1]!).getByText("Attack Vector (AV)")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("Network (N)")).toBeInTheDocument();
    expect(within(rows[1]!).getByText(/jarak jauh/)).toBeInTheDocument();
  });

  it("v4.0 menyebut versinya", () => {
    render(<CvssDetails finding={f({ cvss_version: "4.0", cvss_base_score: 5.1, cvss_rating: "Medium", cvss_vector: "CVSS:4.0/AV:N" })} />);
    expect(screen.getByText("CVSS v4.0")).toBeInTheDocument();
    expect(screen.getByText("5.1 (Medium)")).toBeInTheDocument();
  });

  it("skor manual tanpa vector: tanpa baris vector dan tanpa tabel", () => {
    render(<CvssDetails finding={f({ cvss_base_score: 5.5, cvss_rating: "Medium", cvss_score: "5.5" })} />);
    const region = screen.getByRole("region", { name: "CVSS" });
    expect(within(region).getByText("5.5 (Medium)")).toBeInTheDocument();
    expect(within(region).queryByRole("table")).not.toBeInTheDocument();
    expect(within(region).queryByText(/^CVSS:/)).not.toBeInTheDocument();
  });

  it("temuan lama dengan skor tetapi vector terpotong menampilkan teks lamanya", () => {
    render(<CvssDetails finding={f({ cvss_base_score: 10, cvss_rating: "Critical", cvss_score: "10.0 — CVSS:3.1/AV:N" })} />);
    expect(screen.getByText("10.0 (Critical)")).toBeInTheDocument();
    expect(screen.getByText("10.0 — CVSS:3.1/AV:N")).toBeInTheDocument();
  });

  it("hanya teks lama tanpa skor terbaca tetap ditampilkan", () => {
    render(<CvssDetails finding={f({ cvss_score: "belum dinilai" })} />);
    expect(screen.getByText("belum dinilai")).toBeInTheDocument();
  });

  it("tanpa CVSS apa pun tidak merender apa-apa", () => {
    const { container } = render(<CvssDetails finding={f({})} />);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    const second = render(<CvssDetails finding={f({ cvss_score: "  ", cvss_base_score: null })} />);
    expect(second.container).toBeEmptyDOMElement();
  });
});
