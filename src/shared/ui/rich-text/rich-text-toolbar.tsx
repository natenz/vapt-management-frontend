import { useEditorState, type Editor } from "@tiptap/react";
import { Bold, Code, Italic, List, ListOrdered, Redo2, Underline, Undo2, type LucideIcon } from "lucide-react";
import { Fragment, use } from "react";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { ScopeContext } from "./scope";

type Tool = { name: string; keys: string; icon: LucideIcon; run: (editor: Editor) => void; pressed?: string; can?: "undo" | "redo" };

const GROUPS: Tool[][] = [
  [
    { name: "Bold", keys: "Ctrl+B", icon: Bold, pressed: "bold", run: (e) => e.commands.toggleBold() },
    { name: "Italic", keys: "Ctrl+I", icon: Italic, pressed: "italic", run: (e) => e.commands.toggleItalic() },
    { name: "Underline", keys: "Ctrl+U", icon: Underline, pressed: "underline", run: (e) => e.commands.toggleUnderline() },
  ],
  [
    { name: "Bulleted list", keys: "Ctrl+Shift+8", icon: List, pressed: "bulletList", run: (e) => e.commands.toggleBulletList() },
    { name: "Numbered list", keys: "Ctrl+Shift+7", icon: ListOrdered, pressed: "orderedList", run: (e) => e.commands.toggleOrderedList() },
    { name: "Code", keys: "Ctrl+E", icon: Code, pressed: "code", run: (e) => e.commands.toggleCode() },
  ],
  [
    { name: "Undo", keys: "Ctrl+Z", icon: Undo2, can: "undo", run: (e) => e.commands.undo() },
    { name: "Redo", keys: "Ctrl+Y", icon: Redo2, can: "redo", run: (e) => e.commands.redo() },
  ],
];
const TOOLS = GROUPS.flat();

/** Tombol format untuk kotak teks yang sedang dipakai di `RichTextScope` yang sama. */
export function RichTextToolbar({ className }: { className?: string }) {
  const scope = use(ScopeContext);
  const editor = scope?.active ?? null;
  const state = useEditorState({
    editor,
    // Membaca `editor` langsung: yang diberikan hook ini masih yang lama sampai ada perubahan berikutnya.
    selector: () => (editor ? Object.fromEntries(TOOLS.map((t) => [t.name, t.pressed ? editor.isActive(t.pressed) : editor.can()[t.can!]()])) : null),
  });
  return (
    <div
      role="toolbar"
      aria-label="Text formatting"
      className={cn("flex flex-wrap items-center border-b border-border bg-surface py-1.5 sm:gap-0.5", className)}
      // Kotak teksnya tetap dipakai selama tombol ini diklik.
      onMouseDown={(event) => event.preventDefault()}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!event.currentTarget.contains(next) && !editor?.view.dom.contains(next)) scope?.setActive(null);
      }}
    >
      {GROUPS.map((group, i) => (
        <Fragment key={group[0]!.name}>
          {i > 0 ? <span aria-hidden className="mx-0.5 h-5 w-px bg-border sm:mx-1" /> : null}
          {group.map((tool) => {
            const on = Boolean(state?.[tool.name]);
            return (
              <Button
                key={tool.name}
                type="button"
                variant="quiet"
                size="icon"
                aria-label={tool.name}
                title={editor ? `${tool.name} (${tool.keys})` : "Click inside a text first"}
                aria-pressed={tool.pressed ? on : undefined}
                disabled={!editor || (tool.can ? !on : false)}
                className="aria-pressed:bg-surface-hover aria-pressed:text-brand"
                onClick={() => {
                  if (!editor) return;
                  tool.run(editor);
                  editor.view.focus();
                }}
              >
                <tool.icon aria-hidden />
              </Button>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
