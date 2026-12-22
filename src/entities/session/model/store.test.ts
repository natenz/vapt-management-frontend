import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionUserFor } from "@/shared/testing/default-access";
import { useSession } from "./store";

const KEY = "vapt-session";
const user = sessionUserFor("tech_lead", 2);
const FUTURE = "2099-01-01T00:00:00Z";
const saved = (token: string | null, signedOut = false) =>
  JSON.stringify({ state: { token, expiresAt: token ? FUTURE : null, user: token ? user : null, signedOut }, version: 0 });

/** Meniru tab lain yang menulis ke storage bersama: tab ini hanya menerima kejadian `storage`. */
function otherTabWrites(value: string | null) {
  const oldValue = localStorage.getItem(KEY);
  if (value === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, value);
  window.dispatchEvent(new StorageEvent("storage", { key: KEY, oldValue, newValue: value, storageArea: localStorage }));
}

const login = (token: string) => useSession.getState().setSession({ access_token: token, expires_at: FUTURE, user });

beforeEach(() => {
  useSession.setState({ token: null, expiresAt: null, user: null, signedOut: false });
  localStorage.clear();
  sessionStorage.clear();
});

describe("sesi login dibagi antar tab", () => {
  it("disimpan di localStorage, bukan sessionStorage, supaya tab baru langsung masuk", () => {
    login("T1");
    expect(localStorage.getItem(KEY)).toContain("T1");
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("login di tab lain langsung terbaca di tab ini", async () => {
    otherTabWrites(saved("T2"));
    await vi.waitFor(() => expect(useSession.getState().token).toBe("T2"));
    expect(useSession.getState().user?.sys_user_id).toBe(user.sys_user_id);
  });

  it("keluar di tab lain ikut mengeluarkan tab ini, dan login berikutnya tidak diarahkan ke halaman terakhir", async () => {
    login("T1");
    otherTabWrites(saved(null, true));
    await vi.waitFor(() => expect(useSession.getState().token).toBeNull());
    expect(useSession.getState().signedOut).toBe(true);
  });

  it("storage yang dikosongkan ikut mengeluarkan tab ini", async () => {
    login("T1");
    otherTabWrites(null);
    await vi.waitFor(() => expect(useSession.getState().token).toBeNull());
    expect(useSession.getState().user).toBeNull();
  });

  it("kunci lain di storage tidak mengganggu sesi", () => {
    login("T1");
    window.dispatchEvent(new StorageEvent("storage", { key: "vapt-theme", newValue: "dark", storageArea: localStorage }));
    expect(useSession.getState().token).toBe("T1");
  });
});

describe("sesi lama di sessionStorage", () => {
  it("dipindah ke localStorage sekali saja, supaya yang sedang masuk tidak terlempar saat versi ini terpasang", async () => {
    sessionStorage.setItem(KEY, saved("lama"));
    vi.resetModules();
    const { useSession: fresh } = await import("./store");
    expect(fresh.getState().token).toBe("lama");
    expect(localStorage.getItem(KEY)).toContain("lama");
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("tidak menimpa sesi yang sudah ada di localStorage, tetapi tetap dibersihkan", async () => {
    localStorage.setItem(KEY, saved("baru"));
    sessionStorage.setItem(KEY, saved("lama"));
    vi.resetModules();
    const { useSession: fresh } = await import("./store");
    expect(fresh.getState().token).toBe("baru");
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});
