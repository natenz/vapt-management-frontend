import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { LoginResult, User } from "@/shared/api/schemas";

export type SessionState = {
  token: string | null;
  expiresAt: string | null;
  user: User | null;
  setSession: (r: LoginResult) => void;
  setUser: (u: User) => void;
  clear: () => void;
  /** Keluar atas kemauan pengguna. Login berikutnya selalu ke dashboard, bukan ke halaman terakhir. */
  signOut: () => void;
  signedOut: boolean;
};

const KEY = "vapt-session";

// Versi sebelumnya menyimpan sesi per tab di sessionStorage. Pindahkan sekali supaya yang sedang masuk
// tidak terlempar saat versi ini terpasang; yang sudah ada di localStorage tidak ditimpa.
function moveLegacySession() {
  const legacy = sessionStorage.getItem(KEY);
  if (legacy === null) return;
  if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, legacy);
  sessionStorage.removeItem(KEY);
}
moveLegacySession();

// localStorage: sesi dibagi ke semua tab (tab baru langsung masuk) dan bertahan sampai token habis (24 jam),
// meski browser ditutup. BE belum memakai cookie HttpOnly / refresh token.
export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      token: null,
      expiresAt: null,
      user: null,
      setSession: (r) => set({ token: r.access_token, expiresAt: r.expires_at, user: r.user, signedOut: false }),
      setUser: (user) => set({ user }),
      clear: () => set({ token: null, expiresAt: null, user: null }),
      signedOut: false,
      signOut: () => set({ token: null, expiresAt: null, user: null, signedOut: true }),
    }),
    { name: KEY, storage: createJSONStorage(() => localStorage) },
  ),
);

// Tab lain mengubah sesi (login, ganti role, keluar): ikuti, supaya semua tab selalu satu akun.
window.addEventListener("storage", (event) => {
  if (event.key !== null && event.key !== KEY) return;
  // Storage dikosongkan: tidak ada yang bisa dibaca ulang, jadi keluarkan tab ini.
  if (event.newValue === null) useSession.getState().clear();
  else void useSession.persist.rehydrate();
});

export function isExpired(expiresAt: string | null) {
  return !expiresAt || new Date(expiresAt).getTime() <= Date.now();
}
