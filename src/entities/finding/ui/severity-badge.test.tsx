import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SeverityBadge, SEVERITY_ORDER, SEVERITY_SOLID, severityRank } from "./severity-badge";

describe("SeverityBadge", () => {
  it("memakai blok warna penuh yang sama untuk setiap severity", () => {
    for (const severity of SEVERITY_ORDER) {
      const { container, unmount } = render(<SeverityBadge severity={severity} />);
      const badge = container.querySelector('[data-slot="severity-badge"]');

      expect(badge, `${severity} harus merender badge`).not.toBeNull();
      expect(badge).toHaveClass(`bg-sev-${severity}`, `text-sev-${severity}-on`);
      // Gaya pudar (ground -bg) tidak dipakai lagi di mana pun.
      expect(badge?.className).not.toContain(`bg-sev-${severity}-bg`);
      // Warna tidak pernah sendirian: katanya selalu ikut.
      expect(badge?.textContent?.trim(), `${severity} harus punya kata`).not.toBe("");

      unmount();
    }
  });

  it("menandai severity lewat data-attribute agar bisa diuji dan di-style", () => {
    render(<SeverityBadge severity="critical" />);
    expect(screen.getByText("Critical").closest("[data-severity]")).toHaveAttribute(
      "data-severity",
      "critical",
    );
  });

  it("menyediakan warna blok untuk pemanggil yang hanya butuh angka", () => {
    for (const severity of SEVERITY_ORDER) {
      expect(SEVERITY_SOLID[severity]).toBe(`bg-sev-${severity} text-sev-${severity}-on`);
    }
  });

  it("mengurutkan severity dari yang paling berat", () => {
    expect(severityRank("critical")).toBe(0);
    expect(severityRank("info")).toBe(SEVERITY_ORDER.length - 1);

    const shuffled = ["low", "critical", "medium"] as const;
    expect([...shuffled].sort((a, b) => severityRank(a) - severityRank(b))).toEqual([
      "critical",
      "medium",
      "low",
    ]);
  });

  it("menampilkan jumlah dengan angka tabular saat diberikan", () => {
    render(<SeverityBadge severity="high" count={11} />);
    expect(screen.getByText("11")).toHaveClass("tabular");
  });
});
