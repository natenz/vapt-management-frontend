import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { PmItem } from "../model/pm-metrics";
import { RetestQueueCard } from "./pentester/finding-cards";
import { PmActionCard } from "./pm/pm-action-card";

type RetestProps = Parameters<typeof RetestQueueCard>[0];

const project = { project_id: 7, project_name: "Audit Portal", status: { status_process_id: 7, status_name: "Retesting" } };

describe("tautan dashboard ke bagian proyek", () => {
  it("kartu Siap Diuji Ulang membuka tab Temuan", () => {
    const groups = [
      { project, findings: [{ vulna_id: 1, custom_title: "SQLi login", severity: "high" }] },
    ] as unknown as RetestProps["groups"];
    render(
      <MemoryRouter>
        <RetestQueueCard groups={groups} isLoading={false} failed={0} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Buka" })).toHaveAttribute("href", "/projects/7/findings");
  });

  it.each([
    ["Scoping", "/projects/7/assets"],
    ["Remediasi", "/projects/7"],
  ])("kartu tindakan PM saat %s menuju %s", (status, href) => {
    const rows = [
      { project, status, myTurn: true, dateLabel: "Selesai", date: "2026-12-10", days: 9 },
    ] as unknown as PmItem[];
    render(
      <MemoryRouter>
        <PmActionCard rows={rows} isLoading={false} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /Audit Portal/ })).toHaveAttribute("href", href);
  });
});
