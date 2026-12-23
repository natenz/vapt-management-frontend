import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "../model/types";
import { FindingDetailView } from "./finding-detail-view";

vi.mock("../api", () => ({ getEvidencePhoto: vi.fn(() => Promise.reject(new Error("offline"))) }));
afterEach(cleanup);

const web = {
  vulna_id: 1, project_id: 1, asset_id: 1, pentester_id: 1, custom_title: "SQL Injection", severity: "Critical", status: "open",
  endpoint: "POST /login", ip_domain: "ib.example.com", app_name: "Internet Banking", description: "Input masuk ke query.",
  impact: "Data akun terbaca.", recommendation: "Pakai query berparameter.", references: "https://example.com/sqli",
  status_note: "Diterima klien",
} as Finding;

const openTab = (name: string) => userEvent.click(screen.getByRole("tab", { name }));

describe("FindingDetailView", () => {
  it("membagi detail ke tab, dimulai dari ringkasan", async () => {
    render(<FindingDetailView finding={web} assetType="web" />);

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("POST /login")).toBeInTheDocument();
    expect(screen.getByText("ib.example.com")).toBeInTheDocument();
    expect(screen.getByText("Diterima klien")).toBeInTheDocument();
    expect(screen.queryByText("Input masuk ke query.")).not.toBeInTheDocument();

    await openTab("Description");
    expect(screen.getByText("Input masuk ke query.")).toBeInTheDocument();
    expect(screen.getByText("Data akun terbaca.")).toBeInTheDocument();

    await openTab("Recommendation");
    expect(screen.getByText("Pakai query berparameter.")).toBeInTheDocument();
    expect(screen.getByText("https://example.com/sqli")).toBeInTheDocument();
  });

  it("temuan network menaruh skenario dan catatan pentester di Description", async () => {
    const network = {
      ...web, device_name: "Core switch", ip_address: "10.0.0.1", test_scenario: "Scan port terbuka.", pentester_note: "Telnet aktif.",
    } as Finding;
    render(<FindingDetailView finding={network} assetType="network" />);
    expect(screen.getByText("Core switch")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.1")).toBeInTheDocument();

    await openTab("Description");
    expect(screen.getByText("Scan port terbuka.")).toBeInTheDocument();
    expect(screen.getByText("Telnet aktif.")).toBeInTheDocument();
  });

  it("menampilkan format di teks temuan, dan payload persis seperti diketik", async () => {
    const payload = "<img src=x onerror=alert(1)> **x**";
    const { container } = render(
      <FindingDetailView
        finding={{ ...web, description: payload, impact: "- [b]Data[/b] akun\n- Saldo", recommendation: "1. Buka [code]/login[/code]", references: "[u]OWASP[/u]" }}
        assetType="web"
      />,
    );
    await openTab("Description");
    expect(screen.getByText(payload)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Data").tagName).toBe("STRONG");
    expect(screen.getByText("Saldo").tagName).toBe("LI");

    await openTab("Recommendation");
    expect(screen.getByText("/login").tagName).toBe("CODE");
    expect(screen.getByText("OWASP").tagName).toBe("U");
  });

  it("isian lain tetap teks polos, termasuk penandanya", async () => {
    const network = { ...web, device_name: "[b]sw[/b]", ip_address: "10.0.0.1", test_scenario: "[b]scan[/b]", pentester_note: "[i]n[/i]", impact: "" } as Finding;
    render(<FindingDetailView finding={{ ...network, status_note: "[u]ok[/u]" } as Finding} assetType="network" />);
    expect(screen.getByText("[b]sw[/b]")).toBeInTheDocument();
    expect(screen.getByText("[u]ok[/u]")).toBeInTheDocument();
    await openTab("Description");
    expect(screen.getByText("[b]scan[/b]")).toBeInTheDocument();
    expect(screen.getByText("[i]n[/i]")).toBeInTheDocument();
    expect(screen.getByText("Impact").nextElementSibling).toHaveTextContent(/^-$/);
  });

  it("tab Evidence menampilkan berkas, atau bilang belum ada", async () => {
    const { unmount } = render(<FindingDetailView finding={web} assetType="web" />);
    await openTab("Evidence");
    expect(screen.getByText("No evidence uploaded.")).toBeInTheDocument();
    unmount();

    render(<FindingDetailView finding={{ ...web, evidences: [{ evidence_id: 5, file_name: "bukti.png", s3_bucket: "lama" }] } as Finding} assetType="web" />);
    await openTab("Evidence");
    expect(screen.getByText("bukti.png")).toBeInTheDocument();
  });
});
