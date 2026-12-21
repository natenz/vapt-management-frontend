import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FacetFilter } from "./facet-filter";

afterEach(cleanup);

const options = [
  { value: "Draft", count: 0 },
  { value: "Remediasi", label: "Remediation", count: 3 },
];

describe("FacetFilter", () => {
  it("selalu satu bentuk: kotak cari dan centang yang terlihat walau belum dipilih", () => {
    const onChange = vi.fn();
    render(<FacetFilter title="Status" options={options} selected={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter Status" }));

    expect(screen.getByRole("searchbox", { name: "Search Status" })).toHaveAttribute("placeholder", "Search status...");
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    fireEvent.click(screen.getByRole("checkbox", { name: /Remediation/ }));
    expect(onChange).toHaveBeenCalledWith(["Remediasi"]);
  });

  it("menyaring pilihan dari kotak cari, dan menghapus semua pilihan", () => {
    const onChange = vi.fn();
    render(<FacetFilter title="Status" options={options} selected={["Draft"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter Status: Draft" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search Status" }), { target: { value: "remed" } });
    expect(screen.queryByRole("checkbox", { name: /Draft/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
