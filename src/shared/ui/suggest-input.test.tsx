import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SuggestInput } from "./suggest-input";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const items = [{ value: "1", label: "SQL Injection", hint: "Critical" }, { value: "2", label: "Weak Password Policy", hint: "Medium" }];

function Harness({ onPick, initial = "" }: { onPick: (value: string, typed: boolean) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  return <SuggestInput aria-label="Name" value={text} onChange={setText} options={items} onPick={onPick} listLabel="From catalog" />;
}

const box = () => screen.getByRole("combobox", { name: "Name" });
const listed = () => within(screen.getByRole("listbox", { name: "From catalog" })).queryAllByRole("option").map((o) => o.textContent);

describe("SuggestInput", () => {
  it("menerima tulisan bebas dan menyaring saran dari yang sedang diketik", () => {
    render(<Harness onPick={() => {}} />);
    fireEvent.change(box(), { target: { value: "sql" } });
    expect(box()).toHaveValue("sql");
    expect(listed()).toEqual(["SQL InjectionCritical"]);
    fireEvent.change(box(), { target: { value: "judul saya sendiri" } });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box()).toHaveValue("judul saya sendiri");
  });

  it("dibuka tanpa mengetik menampilkan semua saran walau isian sudah ada, dan memberi tahu bahwa belum mengetik", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} initial="Judul lama" />);
    fireEvent.click(box());
    expect(listed()).toHaveLength(2);
    fireEvent.click(screen.getByRole("option", { name: /Weak Password/ }));
    expect(onPick).toHaveBeenCalledWith("2", false);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("diklik lagi sesudah menulis judul sendiri, semua saran tampil kembali", () => {
    render(<Harness onPick={() => {}} />);
    fireEvent.change(box(), { target: { value: "judul saya sendiri" } });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.click(box());
    expect(listed()).toHaveLength(2);
  });

  it("Enter memilih hanya bila sebuah saran disorot", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    fireEvent.change(box(), { target: { value: "sql" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith("1", true);
  });
});
