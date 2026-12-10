import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PROJECT_STATUSES } from "@/shared/api/schemas";
import { ProjectStatusBadge } from "./project-status-badge";
import { projectStatusLabel } from "@/shared/lib/status-label";

describe("ProjectStatusBadge", () => {
  it("merender setiap status dengan ikon semantik dan teks", () => {
    for (const status of PROJECT_STATUSES) {
      const { container, unmount } = render(<ProjectStatusBadge name={status} />);
      const badge = container.querySelector('[data-slot="project-status-badge"]');

      expect(badge, `Status ${status} harus merender elemen badge`).not.toBeNull();
      expect(badge?.textContent?.trim()).toBe(projectStatusLabel(status));
      expect(
        badge?.querySelector("svg"),
        `Status ${status} harus memiliki ikon SVG`,
      ).not.toBeNull();

      unmount();
    }
  });

  it("berupa blok warna penuh berisi ikon dan nama status, sama di kedua tema", () => {
    const { container } = render(<ProjectStatusBadge name="Scoping" />);
    const chip = container.querySelector('[data-slot="project-status-chip"]');

    expect(chip).toHaveClass("rounded-sm", "bg-cyan-700", "text-white");
    expect(chip?.textContent?.trim()).toBe("Scoping");
    expect(chip?.querySelector("svg")).not.toBeNull();
    expect(chip?.className).not.toContain("dark:");
  });

  it("memberi warna berbeda untuk tiap status", () => {
    const colors = PROJECT_STATUSES.map((status) => {
      const { container, unmount } = render(<ProjectStatusBadge name={status} />);
      const color = container.querySelector('[data-slot="project-status-chip"]')!.className.split(" ").find((c) => c.startsWith("bg-"));
      unmount();
      return color;
    });
    expect(new Set(colors).size).toBe(PROJECT_STATUSES.length);
  });

  it("menangani nilai kosong atau null secara aman tanpa error", () => {
    render(<ProjectStatusBadge name={null} />);
    expect(screen.getByText("-")).toBeInTheDocument();
  });
});
