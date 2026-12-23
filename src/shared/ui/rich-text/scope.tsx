import type { Editor } from "@tiptap/react";
import { createContext, useMemo, useState, type ReactNode } from "react";

type Scope = { active: Editor | null; setActive: (editor: Editor | null) => void };

/** Kotak teks yang sedang dipakai, supaya satu toolbar cukup untuk semua kotak di dalamnya. */
export const ScopeContext = createContext<Scope | null>(null);

export function RichTextScope({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Editor | null>(null);
  return <ScopeContext value={useMemo(() => ({ active, setActive }), [active])}>{children}</ScopeContext>;
}
