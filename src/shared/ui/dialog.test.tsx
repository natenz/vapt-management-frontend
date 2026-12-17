import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "./dialog";

// Radix baru memasang pendengar "klik di luar" sesudah satu tick.
const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function clickOutside(persistent: boolean) {
  const onOpenChange = vi.fn();
  render(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent persistent={persistent} aria-describedby={undefined}>
        <DialogTitle>Form</DialogTitle>
      </DialogContent>
    </Dialog>,
  );
  await nextTick();
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
  return onOpenChange;
}

describe("DialogContent persistent", () => {
  it("klik di luar tidak menutup dialog berisi form", async () => {
    const onOpenChange = await clickOutside(true);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Form" })).toBeInTheDocument();
  });

  it("tanpa persistent klik di luar tetap menutup", async () => {
    const onOpenChange = await clickOutside(false);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
