import { describe, expect, it } from "vitest";
import { preferredCwe } from "./preferred-cwe";

const library = [
  { cwe_id: 20, mapping: "discouraged" },
  { cwe_id: 22, mapping: "allowed_with_review" },
  { cwe_id: 502, mapping: "allowed" },
  { cwe_id: 917, mapping: "allowed" },
];

describe("CWE yang diisikan dari sebuah CVE", () => {
  it("mendahulukan yang boleh dipakai sebagai label, bukan sekadar nomor terkecil", () => {
    expect(preferredCwe([20, 400, 502, 917], library)).toBe(502);
    expect(preferredCwe([20, 22], library)).toBe(22);
  });

  it("yang tidak ada di pustaka tetap lebih baik daripada yang tidak disarankan", () => {
    expect(preferredCwe([20, 755], library)).toBe(755);
  });

  it("tanpa pustaka mengambil yang pertama, dan tanpa CWE tidak mengisi apa-apa", () => {
    expect(preferredCwe([20, 502], [])).toBe(20);
    expect(preferredCwe([], library)).toBeUndefined();
  });
});
