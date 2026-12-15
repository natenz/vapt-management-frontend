import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pencil, Trash2 } from "lucide-react";
import { RowActions } from "./row-actions";

const actions = (onEdit = vi.fn(), onDelete = vi.fn()) => [
  { label: "Edit", icon: <Pencil />, onSelect: onEdit },
  { label: "Delete", icon: <Trash2 />, onSelect: onDelete, danger: true },
];

describe("RowActions", () => {
  it("menyimpan aksi baris di satu tombol ⋯", async () => {
    const onEdit = vi.fn();
    const user = userEvent.setup();
    render(<RowActions label="Actions for SQL Injection" actions={actions(onEdit)} />);

    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Actions for SQL Injection" }));
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));

    await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
    // Fokus kembali ke tombol ⋯, supaya dialog yang dibuka aksi itu pulang ke baris yang sama.
    expect(screen.getByRole("button", { name: "Actions for SQL Injection" })).toHaveFocus();
  });

  it("tidak meneruskan klik ke baris di bawahnya", async () => {
    const onRow = vi.fn();
    const onDelete = vi.fn();
    const user = userEvent.setup();
    render(
      <div onClick={onRow}>
        <RowActions label="Actions" actions={actions(vi.fn(), onDelete)} />
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));

    await waitFor(() => expect(onDelete).toHaveBeenCalled());
    expect(onRow).not.toHaveBeenCalled();
  });

  it("menandai jelas yang sedang ditunjuk: item menu, aksi berbahaya, dan tombol ⋯ selagi menunya terbuka", async () => {
    const user = userEvent.setup();
    render(<RowActions label="Actions" actions={actions()} />);
    const trigger = screen.getByRole("button", { name: "Actions" });
    expect(trigger).toHaveClass("hover:bg-surface-hover", "data-[state=open]:bg-surface-hover");

    await user.click(trigger);
    expect(screen.getByRole("menuitem", { name: "Edit" })).toHaveClass("cursor-pointer", "data-[highlighted]:bg-surface-hover");
    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveClass("data-[highlighted]:bg-error-hover");
  });

  it("tidak merender apa pun tanpa aksi", () => {
    const { container } = render(<RowActions label="Actions" actions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
