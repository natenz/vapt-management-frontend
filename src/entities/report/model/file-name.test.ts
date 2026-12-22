import { describe, expect, it } from "vitest";
import { reportFileName } from "./file-name";

const form = { report_type: "Final Report", report_date: "2027-01-05" } as const;

describe("reportFileName", () => {
  it("memuat jenis, proyek, dan tanggal report", () => {
    expect(reportFileName(form, "docx", "Portal Customer (2026)")).toBe("final-report-portal-customer-2026-20270105.docx");
  });
  it("menambahkan nama asset untuk report satu asset", () => {
    expect(reportFileName(form, "pdf", "Portal", "API / Checkout")).toBe("final-report-portal-api-checkout-20270105.pdf");
  });
});
