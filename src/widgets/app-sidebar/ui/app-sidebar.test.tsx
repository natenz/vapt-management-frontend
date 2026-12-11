import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { useSession } from "@/entities/session";
import { sessionUserFor, type BuiltInRole } from "@/shared/testing/default-access";
import { AppSidebar } from "./app-sidebar";

function mount(role: BuiltInRole) {
  useSession.setState({ user: sessionUserFor(role) });
  render(
    <MemoryRouter>
      <AppSidebar />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  useSession.getState().clear();
});

describe("AppSidebar", () => {
  it("tidak memuat My Account: halaman itu dibuka lewat menu avatar di header", () => {
    mount("super_admin");
    expect(screen.getByRole("link", { name: "Manage Users" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My Account" })).not.toBeInTheDocument();
  });

  it("role tanpa menu admin tidak mendapat judul Account yang kosong", () => {
    mount("pentester");
    expect(screen.getByRole("link", { name: "Projects" })).toBeInTheDocument();
    expect(screen.queryByText("Account")).not.toBeInTheDocument();
  });
});
