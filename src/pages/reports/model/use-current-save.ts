import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useBlocker } from "react-router";
import type { SaveHandle } from "./use-autosave";

const IDLE = { status: "saved" as const, message: undefined };

/**
 * Bagian yang sedang disunting. Pindah bagian, proyek, atau halaman menyimpan dulu; kalau tidak bisa disimpan
 * (belum sah, gagal, bertabrakan), ditanyakan dulu.
 */
export function useCurrentSave() {
  const session = useRef<SaveHandle>(undefined);
  const [current, setCurrent] = useState<SaveHandle>();
  const register = useCallback((next: SaveHandle | undefined) => {
    session.current = next;
    setCurrent(next);
  }, []);
  const saveState = useSyncExternalStore(
    useCallback((listener: () => void) => current?.subscribe(listener) ?? (() => {}), [current]),
    () => current?.getState() ?? IDLE,
  );

  const blocker = useBlocker(useCallback(() => Boolean(session.current?.unsaved), []));
  const [stuck, setStuck] = useState(false);
  // Naik tiap kali ketikan dibuang: bagian yang tetap terbuka dimulai lagi dari yang tersimpan.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    let active = true;
    void (session.current?.flush() ?? Promise.resolve(true)).then((saved) => {
      if (!active) return;
      if (saved) blocker.proceed(); else setStuck(true);
    });
    return () => { active = false; };
  }, [blocker]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!session.current?.unsaved) return;
      event.preventDefault();
      void session.current.flush();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return {
    session,
    register,
    saveState,
    opened,
    leaving: stuck && blocker.state === "blocked",
    stay: () => {
      setStuck(false);
      if (blocker.state === "blocked") blocker.reset();
    },
    leave: () => {
      setStuck(false);
      session.current?.discard();
      setOpened((n) => n + 1);
      if (blocker.state === "blocked") blocker.proceed();
    },
  };
}
