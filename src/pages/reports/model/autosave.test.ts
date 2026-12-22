import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/api";
import { Autosave, type Snapshot } from "./autosave";

type Values = { title: string; text: string; tags: string[] };
type Saved = Snapshot<Values, number>;

const conflict = () => new ApiError("Someone else changed this finding in the meantime.", 409);

/** Server kecil: menolak (409) kalau versi yang dikirim bukan yang terakhir. */
function server(values: Values) {
  let state: Saved = { values, version: 1 };
  return {
    get state() { return state; },
    /** Perubahan orang lain. */
    change: (patch: Partial<Values>) => { state = { values: { ...state.values, ...patch }, version: state.version + 1 }; },
    save: vi.fn(async ({ changes, version }: { changes: Partial<Values>; version: number }) => {
      if (version !== state.version) throw conflict();
      state = { values: { ...state.values, ...changes }, version: version + 1 };
      return state;
    }),
    load: vi.fn(async () => state),
  };
}

function setup(over: Partial<ConstructorParameters<typeof Autosave<Values, number>>[0]> = {}) {
  const api = server({ title: "Judul", text: "Isi", tags: ["a"] });
  const onSaved = vi.fn();
  const autosave = new Autosave<Values, number>({ initial: api.state, save: api.save, load: api.load, newer: (a, b) => a > b, onSaved, delay: 800, ...over });
  return { api, autosave, onSaved };
}

const pause = (ms = 800) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("Autosave", () => {
  it("menyimpan sekali sesudah berhenti mengetik, hanya isian yang berubah", async () => {
    const { api, autosave, onSaved } = setup();
    autosave.update({ text: "Isi b" });
    await pause(500);
    autosave.update({ text: "Isi baru" });
    expect(autosave.getState().status).toBe("dirty");
    await pause(500);
    expect(api.save).not.toHaveBeenCalled();
    await pause(300);
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.save.mock.calls[0]![0]).toMatchObject({ changes: { text: "Isi baru" }, version: 1 });
    expect(autosave.getState().status).toBe("saved");
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("isian yang kembali seperti semula tidak dikirim", async () => {
    const { api, autosave } = setup();
    autosave.update({ text: "x" });
    autosave.update({ text: "Isi", tags: ["a"] });
    expect(autosave.getState().status).toBe("saved");
    await pause();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("isian yang belum sah tidak dikirim, dan sebabnya disebut", async () => {
    const { api, autosave } = setup({ validate: (v) => (v.title.trim() ? undefined : "Title is required") });
    autosave.update({ title: " " });
    expect(autosave.getState()).toMatchObject({ status: "invalid", message: "Title is required" });
    await pause();
    expect(api.save).not.toHaveBeenCalled();
    expect(await autosave.flush()).toBe(false);
    autosave.update({ title: "Judul baru" });
    await pause();
    expect(autosave.getState().status).toBe("saved");
  });

  it("mengetik selama menyimpan: ketikan tidak hilang, dan dikirim sesudahnya dengan versi baru", async () => {
    let finish = () => {};
    const { api, autosave } = setup();
    const real = api.save.getMockImplementation()!;
    api.save.mockImplementationOnce(async (request) => { await new Promise<void>((r) => { finish = r; }); return real(request); });
    autosave.update({ text: "satu" });
    await pause();
    expect(autosave.getState().status).toBe("saving");
    autosave.update({ text: "satu dua" });
    await pause(2000);
    expect(api.save).toHaveBeenCalledTimes(1); // tidak pernah dua sekaligus
    finish();
    await pause(0);
    expect(autosave.getState().draft.text).toBe("satu dua");
    await pause();
    expect(api.save).toHaveBeenCalledTimes(2);
    expect(api.state.values.text).toBe("satu dua");
    expect(autosave.getState().status).toBe("saved");
  });

  it("server merapikan teks: yang sedang diketik tidak berubah, dan tidak dianggap perubahan orang lain", async () => {
    const { api, autosave } = setup();
    const real = api.save.getMockImplementation()!;
    api.save.mockImplementation((request) => real({ ...request, changes: { text: request.changes.text?.trim() } }));
    autosave.update({ text: "halo " });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "saved", outside: 0, draft: { text: "halo " } });
    api.change({ title: "Judul orang lain" });
    autosave.update({ text: "halo dunia" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "saved", conflicts: [] });
    expect(api.state.values).toMatchObject({ title: "Judul orang lain", text: "halo dunia" });
  });

  it("isian lain diubah orang: digabung tanpa bertanya", async () => {
    const { api, autosave } = setup();
    api.change({ title: "Judul orang lain" });
    autosave.update({ text: "punyaku" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "saved", outside: 1, draft: { title: "Judul orang lain", text: "punyaku" } });
    expect(api.state.values).toMatchObject({ title: "Judul orang lain", text: "punyaku" });
  });

  it("isian yang sama diubah orang: tidak ada yang tertimpa sampai dipilih", async () => {
    const { api, autosave } = setup();
    api.change({ text: "punya dia" });
    autosave.update({ text: "punyaku" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "conflict", conflicts: [{ field: "text", theirs: "punya dia" }], draft: { text: "punyaku" } });
    expect(api.state.values.text).toBe("punya dia");
    // Tetap boleh mengetik, tapi belum dikirim.
    autosave.update({ text: "punyaku juga" });
    await pause();
    expect(api.state.values.text).toBe("punya dia");
    expect(await autosave.flush()).toBe(false);

    await autosave.resolve("text", "mine");
    expect(api.state.values.text).toBe("punyaku juga");
    expect(autosave.getState()).toMatchObject({ status: "saved", conflicts: [] });
  });

  it("memilih punya orang lain mengganti ketikan sendiri", async () => {
    const { api, autosave } = setup();
    api.change({ text: "punya dia" });
    autosave.update({ text: "punyaku" });
    await pause();
    const sends = api.save.mock.calls.length;
    await autosave.resolve("text", "theirs");
    expect(autosave.getState()).toMatchObject({ status: "saved", outside: 1, draft: { text: "punya dia" } });
    expect(api.save).toHaveBeenCalledTimes(sends);
  });

  it("gagal menyimpan: ketikan tetap ada dan bisa dicoba lagi", async () => {
    const { api, autosave } = setup();
    api.save.mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0));
    autosave.update({ text: "baru" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "failed", message: "Cannot reach the server.", draft: { text: "baru" } });
    expect(await autosave.flush()).toBe(true);
    expect(api.state.values.text).toBe("baru");
  });

  it("flush menyimpan saat itu juga, termasuk ketikan selama penyimpanan sebelumnya", async () => {
    let finish = () => {};
    const { api, autosave } = setup();
    const real = api.save.getMockImplementation()!;
    api.save.mockImplementationOnce(async (request) => { await new Promise<void>((r) => { finish = r; }); return real(request); });
    autosave.update({ text: "satu" });
    await pause();
    autosave.update({ text: "satu dua" });
    const done = autosave.flush();
    finish();
    expect(await done).toBe(true);
    expect(api.state.values.text).toBe("satu dua");
  });

  it("data yang lebih baru dipakai hanya kalau tidak ada ketikan yang belum tersimpan", () => {
    const { autosave } = setup();
    autosave.adopt({ values: { title: "Baru", text: "Isi", tags: ["a"] }, version: 2 });
    expect(autosave.getState()).toMatchObject({ outside: 1, draft: { title: "Baru" } });
    autosave.adopt({ values: { title: "Basi", text: "Isi", tags: ["a"] }, version: 1 });
    expect(autosave.getState().draft.title).toBe("Baru");
    autosave.update({ text: "ketikan" });
    autosave.adopt({ values: { title: "Lebih baru", text: "Isi", tags: ["a"] }, version: 3 });
    expect(autosave.getState().draft).toMatchObject({ title: "Baru", text: "ketikan" });
  });

  it("versi sama tapi isinya beda (yang tidak menaikkan versi) tetap dipakai", () => {
    const { autosave } = setup();
    autosave.adopt({ values: { title: "Judul", text: "Isi", tags: ["b"] }, version: 1 });
    expect(autosave.getState().draft.tags).toEqual(["b"]);
  });

  it("jawaban server hilang di jalan: teks sendiri yang sudah tersimpan tidak dianggap milik orang lain", async () => {
    const { api, autosave } = setup();
    const real = api.save.getMockImplementation()!;
    api.save.mockImplementationOnce(async (request) => { await real({ ...request, changes: { text: "satu" } }); throw new ApiError("Cannot reach the server.", 0); });
    autosave.update({ text: "satu " });
    await pause();
    expect(autosave.getState().status).toBe("failed");
    api.save.mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0));
    autosave.update({ text: "satu dua" });
    await pause();
    autosave.update({ text: "satu dua tiga" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "saved", conflicts: [] });
    expect(api.state.values.text).toBe("satu dua tiga");
  });

  it("teks lama milik sendiri yang ditulis lagi oleh orang lain tetap dianggap perubahannya", async () => {
    const { api, autosave } = setup();
    autosave.update({ text: "satu" });
    await pause();
    autosave.update({ text: "dua" });
    await pause();
    api.change({ text: "satu" });
    autosave.update({ text: "tiga" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "conflict", conflicts: [{ field: "text", theirs: "satu" }] });
  });

  it("ditolak 409 padahal isinya tidak berubah: sebabnya langsung disebut, tidak dicoba terus", async () => {
    const { api, autosave } = setup();
    api.save.mockRejectedValue(new ApiError("Finding code is already used", 409));
    autosave.update({ title: "Baru" });
    await pause();
    expect(autosave.getState()).toMatchObject({ status: "failed", message: "Finding code is already used" });
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it("isian yang bisa digabung tidak ditanyakan", async () => {
    const { api, autosave } = setup({ combine: (key, _base, mine, theirs) => (key === "tags" ? [...new Set([...(theirs as string[]), ...(mine as string[])])] as never : undefined) });
    api.change({ tags: ["a", "dia"], text: "punya dia" });
    autosave.update({ tags: ["a", "aku"] });
    await pause();
    expect(api.state.values).toMatchObject({ tags: ["a", "dia", "aku"], text: "punya dia" });
    expect(autosave.getState()).toMatchObject({ status: "saved", outside: 1, draft: { tags: ["a", "dia", "aku"] } });
  });

  it("dibuang: tidak ada yang dikirim lagi", async () => {
    const { api, autosave } = setup();
    autosave.update({ text: "tidak jadi" });
    autosave.discard();
    expect(autosave.unsaved).toBe(false);
    await pause();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("refresh mengambil data terbaru tanpa membuang ketikan", async () => {
    const { api, autosave } = setup();
    api.change({ tags: ["a", "b"] });
    await autosave.refresh();
    expect(autosave.getState()).toMatchObject({ status: "saved", draft: { tags: ["a", "b"] } });
  });

  it("refresh yang jawabannya telat tidak mengembalikan teks yang lebih lama", async () => {
    let answer = () => {};
    const { api, autosave } = setup();
    const old = api.state;
    api.load.mockImplementationOnce(async () => { await new Promise<void>((r) => { answer = r; }); return old; });
    const done = autosave.refresh();
    autosave.update({ text: "lebih baru" });
    await pause();
    expect(api.state.values.text).toBe("lebih baru");
    answer();
    await done;
    expect(autosave.getState()).toMatchObject({ status: "saved", conflicts: [], draft: { text: "lebih baru" } });
  });
});
