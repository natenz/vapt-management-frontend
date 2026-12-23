import { closeHistory } from "@tiptap/pm/history";
import { Fragment, Slice, type Mark, type Node as DocumentNode } from "@tiptap/pm/model";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { use, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { cn } from "@/shared/lib/cn";
import { formatRichText, parseRichText } from "@/shared/lib/rich-text";
import { blocksOf, copiedText, literalBlocks, toDocument } from "./document";
import { EXTENSIONS, INPUT_RULES } from "./extensions";
import { cleanPastedHtml, prefersPlainText } from "./paste";
import { RICH_TEXT_STYLE } from "./rich-text";
import { ScopeContext } from "./scope";

type Props = {
  /** Dari `<Field>`; labelnya ikut dipakai sebagai nama kotak ini. */
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  lang?: string;
  className?: string;
  ref?: Ref<{ focus: () => void }>;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

const textOf = (editor: Editor) => formatRichText(blocksOf(editor.state.doc));

/** Pengganti isi dari luar (isi otomatis, pilihan orang lain) jadi satu langkah undo, tanpa memicu `onChange`. */
function replaceContent(editor: Editor, value: string) {
  const { state } = editor;
  const next = state.schema.nodeFromJSON(toDocument(parseRichText(value)));
  editor.view.dispatch(closeHistory(state.tr.replaceWith(0, state.doc.content.size, next.content)).setMeta("preventUpdate", true));
}

/** Teks polos jadi potongan isi: baris dan daftarnya utuh, formatnya ikut tempat ditempel. */
function plainSlice(view: Editor["view"], text: string): Slice {
  const { schema, storedMarks, selection } = view.state;
  const marks = storedMarks ?? selection.$from.marks();
  const nodes = schema.nodeFromJSON(toDocument(literalBlocks(text))).content.content.map((node) => withMarks(node, marks));
  const open = (node: DocumentNode | undefined) => (node?.type.name === "paragraph" ? 1 : 0);
  return new Slice(Fragment.from(nodes), open(nodes[0]), open(nodes.at(-1)));
}

function withMarks(node: DocumentNode, marks: readonly Mark[]): DocumentNode {
  return node.isText ? node.mark(marks) : node.copy(Fragment.from(node.content.content.map((child) => withMarks(child, marks))));
}

/** Kotak teks berformat; nilainya teks biasa dengan penanda (lihat `shared/lib/rich-text`). */
export function RichTextEditor({ id, value, onChange, onBlur, disabled = false, lang, className, ref, "aria-invalid": invalid, "aria-describedby": describedBy }: Props) {
  const scope = use(ScopeContext);
  const [content] = useState(() => toDocument(parseRichText(value)));
  /** Ketikan yang sudah dikirim tapi belum kembali sebagai `value`; React bisa tertinggal beberapa huruf. */
  const sent = useRef<string[]>([]);

  const editorProps = useMemo(() => ({
    attributes: Object.fromEntries(Object.entries({
      id,
      role: "textbox",
      "aria-multiline": "true",
      "aria-labelledby": `${id}-label`,
      "aria-describedby": describedBy,
      "aria-invalid": invalid ? "true" : undefined,
      "aria-disabled": disabled ? "true" : undefined,
      lang,
      class: cn(
        "min-h-24 w-full rounded-sm border border-border-control bg-surface px-3 py-2",
        "text-input text-ink whitespace-break-spaces wrap-break-word outline-none",
        "transition-[color,border-color,box-shadow] duration-150 ease-out",
        "hover:border-ink-secondary focus-visible:border-focus focus-ring",
        "aria-disabled:cursor-not-allowed aria-disabled:border-border-strong aria-disabled:bg-surface-subtle aria-disabled:text-ink-disabled",
        "aria-invalid:border-error",
        RICH_TEXT_STYLE,
        className,
      ),
    }).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    // Baris yang ditulis tidak tertutup toolbar yang menempel di atas.
    scrollMargin: { top: 56, right: 0, bottom: 16, left: 0 },
    scrollThreshold: { top: 56, right: 0, bottom: 16, left: 0 },
    handlePaste: (view: Editor["view"], event: ClipboardEvent) => {
      const html = event.clipboardData?.getData("text/html");
      const text = event.clipboardData?.getData("text/plain");
      if (!html || !text || !prefersPlainText(html)) return false;
      view.dispatch(view.state.tr.replaceSelection(plainSlice(view, text)).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
      return true;
    },
    transformPastedHTML: cleanPastedHtml,
    clipboardTextParser: (text: string, _context: unknown, _plain: boolean, view: Editor["view"]) => plainSlice(view, text),
    clipboardTextSerializer: (slice: Slice) => copiedText(slice.content),
  }), [id, describedBy, invalid, disabled, lang, className]);

  const editor = useEditor({
    extensions: EXTENSIONS,
    enableInputRules: INPUT_RULES,
    enablePasteRules: false,
    // Gayanya dari kelas di atas; CSS sisipan akan ditolak CSP yang ketat.
    injectCSS: false,
    content,
    editable: !disabled,
    editorProps,
    onUpdate: ({ editor: e }) => {
      const text = textOf(e);
      sent.current.push(text);
      onChange(text);
    },
    onFocus: ({ editor: e }) => scope?.setActive(e),
    onBlur: ({ event }) => {
      const next = event.relatedTarget;
      if (!(next instanceof Element && next.closest('[role="toolbar"]'))) scope?.setActive(null);
      onBlur?.();
    },
  });

  useEffect(() => {
    const own = sent.current.lastIndexOf(value);
    if (own >= 0) {
      sent.current.splice(0, own + 1);
      return;
    }
    sent.current = [];
    if (textOf(editor) !== formatRichText(parseRichText(value))) replaceContent(editor, value);
  }, [editor, value]);
  useEffect(() => { editor.setEditable(!disabled, false); }, [editor, disabled]);
  useImperativeHandle(ref, () => ({ focus: () => editor.view.focus() }), [editor]);
  const setActive = scope?.setActive;
  useEffect(() => () => setActive?.(null), [setActive]);

  return <EditorContent editor={editor} className="min-w-0" />;
}
