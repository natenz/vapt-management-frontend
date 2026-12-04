import { describe, expect, it } from "vitest";
import { humanizeErrorMessage } from "./api-error";

describe("humanizeErrorMessage", () => {
  it("IP salah (format BE asli)", () => {
    expect(humanizeErrorMessage("invalid request body", { ip_address: "failed on 'ip'" })).toBe("IP address is not a valid IP (example: 192.168.1.1).");
  });

  it("field description TIDAK salah dibaca sebagai IP", () => {
    const r = humanizeErrorMessage("invalid request body", { description: "failed on 'required'" });
    expect(r).not.toContain("IP");
    expect(r).toBe("description is required.");
  });

  it("beberapa field salah sekaligus -> semuanya disebut", () => {
    const r = humanizeErrorMessage("invalid request body", { asset_type: "failed on 'required'", ip_address: "failed on 'ip'" });
    expect(r).toContain("Asset type is required.");
    expect(r).toContain("IP address is not a valid IP");
  });

  it("aturan gte/max/oneof", () => {
    expect(humanizeErrorMessage("invalid request body", { mandays: "failed on 'gte=0'" })).toBe("Mandays cannot be less than 0.");
    expect(humanizeErrorMessage("invalid request body", { asset_name: "failed on 'max=255'" })).toBe("Asset name can be at most 255 characters.");
    expect(humanizeErrorMessage("invalid request body", { severity: "failed on 'oneof=Critical High'" })).toBe("Severity must be one of: Critical, High.");
  });

  it("tanpa rincian -> pesan umum, bukan teks mentah", () => {
    expect(humanizeErrorMessage("invalid request body")).not.toContain("invalid request body");
  });

  it("menerjemahkan pesan bisnis transisi status", () => {
    expect(humanizeErrorMessage("project must have at least one asset before pentest")).toBe(
      "Add at least 1 asset before the project enters Assessment.",
    );
    expect(humanizeErrorMessage("project template must have at least one resource")).toBe(
      "The project needs at least 1 team member before it is handed to the PM.",
    );
    expect(humanizeErrorMessage("allocated mandays exceed the asset's mandays")).toBe(
      "Allocated mandays are more than the asset's mandays.",
    );
  });

  it("menerjemahkan pola regex dinamis asset tanpa pentester", () => {
    const res = humanizeErrorMessage("asset 'Portal Web' has no pentester assigned in the timeline");
    expect(res).toBe("Asset \"Portal Web\" has no pentester assigned in the schedule yet.");
  });

  it("400 validasi: message sudah Indonesia dan details kosong (tidak ada 'failed on')", async () => {
    const { ApiError, getErrorDetails } = await import("./api-error");
    const { apiRequest, configureHttpAuth } = await import("./http-client");
    (import.meta.env as Record<string, string>).VITE_API_BASE_URL = "http://x/api/v1";
    configureHttpAuth({ getToken: () => null, onUnauthorized: () => {} });
    const { z } = await import("zod");
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false, message: "invalid request body", errors: { ip_address: "failed on 'ip'" } }), {
        status: 400,
      })) as typeof fetch;
    const err = await apiRequest("/x", { method: "POST", body: {} }, z.unknown()).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe("IP address is not a valid IP (example: 192.168.1.1).");
    expect(getErrorDetails(err)).toEqual([]);
    expect(JSON.stringify(err.details ?? "")).not.toContain("failed on");
  });
});
