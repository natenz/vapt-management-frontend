import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Stepper } from "./stepper";

describe("Stepper", () => {
  it("boleh digeser ke samping, tapi tidak pernah memunculkan scrollbar tegak", () => {
    const { container } = render(<Stepper steps={[{ id: "a", label: "Draft" }]} currentIndex={0} />);
    // Di skala layar 125% tinggi isinya berpecahan (96,25px), dan selisih 1px itu memunculkan scrollbar.
    expect(container.firstElementChild).toHaveClass("overflow-x-auto", "overflow-y-hidden");
  });
});
