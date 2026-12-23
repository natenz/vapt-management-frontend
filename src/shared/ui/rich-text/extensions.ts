import { Extension, wrappingInputRule } from "@tiptap/core";
import Bold from "@tiptap/extension-bold";
import Code from "@tiptap/extension-code";
import Document from "@tiptap/extension-document";
import Italic from "@tiptap/extension-italic";
import { BulletList, ListItem, OrderedList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Underline from "@tiptap/extension-underline";
import { UndoRedo } from "@tiptap/extensions";

/** Hanya "- " dan "1. " yang memulai daftar saat diketik, sama dengan yang dibaca kembali dari teks tersimpan. */
const Bullets = BulletList.extend({
  addInputRules() {
    return [wrappingInputRule({ find: /^-\s$/, type: this.type })];
  },
});
const Numbers = OrderedList.extend({
  addInputRules() {
    return [wrappingInputRule({
      find: /^(0|[1-9]\d{0,2})\.\s$/,
      type: this.type,
      getAttributes: (match) => ({ start: Number(match[1]) }),
      joinPredicate: (match, node) => node.childCount + Number(node.attrs.start) === Number(match[1]),
    })];
  },
  // Tempelan teks polos sudah dibaca editor (lihat `rich-text-editor.tsx`).
  addProseMirrorPlugins: () => [],
});
/** Satu butir satu baris; daftar bertingkat tidak didukung. */
const Item = ListItem.extend({
  content: "paragraph",
  addKeyboardShortcuts() {
    // Tab tetap berpindah isian.
    return { Enter: () => this.editor.commands.splitListItem(this.name) };
  },
});

const Keys = Extension.create({
  name: "lineBreak",
  addKeyboardShortcuts() {
    return { "Shift-Enter": () => this.editor.commands.keyboardShortcut("Enter") };
  },
});

export const EXTENSIONS = [Document, Paragraph, Text, Bold, Italic, Underline, Code, Bullets, Numbers, Item, UndoRedo, Keys];

/** `*x*`, `_x_`, dan backtick di payload tidak boleh berubah jadi format saat diketik. */
export const INPUT_RULES = ["bulletList", "orderedList"];
