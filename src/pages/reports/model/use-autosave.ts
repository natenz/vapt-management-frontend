import { useEffect, useState, useSyncExternalStore } from "react";
import { notify } from "@/shared/ui/toast";
import type { Autosave, AutosaveState } from "./autosave";

/** Yang perlu diketahui halaman tentang bagian yang sedang disunting, apa pun isinya. */
export type SaveHandle = Pick<Autosave<object, unknown>, "subscribe" | "flush" | "discard" | "unsaved"> & {
  getState: () => Pick<AutosaveState<object>, "status" | "message">;
};

export type RegisterSave = (session: SaveHandle | undefined) => void;

/** Satu sesi simpan otomatis selama komponennya terpasang. `register` harus fungsi yang tetap. */
export function useAutosave<V extends object, Version>(create: () => Autosave<V, Version>, register: RegisterSave) {
  const [session] = useState(create);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  useEffect(() => {
    register(session);
    return () => {
      register(undefined);
      // Halaman ditutup tanpa lewat pertanyaan "Leave without saving?", mis. sesi login habis.
      if (session.unsaved) {
        void session.flush().then((saved) => {
          if (!saved) notify.info("Your last change was not saved", { description: session.getState().message });
        });
      }
    };
  }, [session, register]);
  return [session, state] as const;
}
