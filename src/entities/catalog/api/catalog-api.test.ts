import { afterEach, describe, expect, it, vi } from "vitest";
import { listCatalog } from "./index";

const entry = (vulna_id: number) => ({ vulna_id, title: `Entri ${vulna_id}`, severity: "Low" });
const reply = (data: unknown, meta?: unknown) => new Response(JSON.stringify({ success: true, message: "ok", data, meta }), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("API katalog", () => {
  it("mengambil semua halaman, bukan hanya 100 entri pertama", async () => {
    const pages = [Array.from({ length: 100 }, (_, i) => entry(i + 1)), [entry(101), entry(102)]];
    const fetchMock = vi.fn(async (url: URL) => {
      const page = Number(url.searchParams.get("page"));
      return reply(pages[page - 1] ?? [], { page, limit: 100, total: 102 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const all = await listCatalog({ status: "approved" });
    expect(all).toHaveLength(102);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![0].searchParams.get("status")).toBe("approved");
  });

  it("satu halaman cukup satu permintaan", async () => {
    const fetchMock = vi.fn(async (_url: URL) => reply([entry(1)], { page: 1, limit: 100, total: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(listCatalog()).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
