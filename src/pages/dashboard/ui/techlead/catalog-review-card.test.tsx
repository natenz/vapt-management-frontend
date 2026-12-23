import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { CatalogVulna } from "@/entities/catalog";
import { CatalogReviewCard } from "./catalog-review-card";

const payload = "<img src=x onerror=alert(1)> **x**";
const entry: CatalogVulna = {
  vulna_id: 1, title: "SQL Injection", severity: "Critical", status: "pending",
  description: `${payload}\n- [b]Data[/b] bocor`, remediation_recommendation: "Pakai [code]query[/code] berparameter.",
};

describe("CatalogReviewCard", () => {
  it("tabel menulis teksnya saja, popup Review menampilkan formatnya", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CatalogReviewCard queue={[entry]} approvedCount={1} isLoading={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("Pakai query berparameter.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("query").tagName).toBe("CODE");
    expect(within(dialog).getByText("Data").tagName).toBe("STRONG");
    expect(within(dialog).getByText(payload)).toBeInTheDocument();
    expect(dialog.querySelector("img")).toBeNull();
  });
});
