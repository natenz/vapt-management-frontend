import type { JSONContent } from "@tiptap/core";
import type { Fragment, Node as DocumentNode } from "@tiptap/pm/model";
import { formatRichText, plainText, splitLines, type RichBlock, type RichSpan } from "@/shared/lib/rich-text";

const MARK_NAMES: Record<string, string> = { b: "bold", i: "italic", u: "underline", c: "code" };
const MARK_KEYS = Object.entries(MARK_NAMES);

const paragraph = (spans: readonly RichSpan[]): JSONContent => ({
  type: "paragraph",
  content: spans.map(({ text, marks }) => ({ type: "text", text, marks: [...marks].map((key) => ({ type: MARK_NAMES[key]! })) })),
});

/** Isi editor dari baris-baris teks. Nomor yang tidak berurutan memulai daftar baru, jadi nomornya tetap seperti ditulis. */
export function toDocument(blocks: readonly RichBlock[]): JSONContent {
  const content: JSONContent[] = [];
  let previous: RichBlock | undefined;
  for (const block of blocks) {
    if (block.kind === "line") {
      content.push(paragraph(block.spans));
    } else {
      const item = { type: "listItem", content: [paragraph(block.spans)] };
      const continues = previous?.kind === block.kind && (block.kind === "bullet" || block.number === (previous.number ?? 0) + 1);
      if (continues) content.at(-1)!.content!.push(item);
      else content.push(block.kind === "bullet" ? { type: "bulletList", content: [item] } : { type: "orderedList", attrs: { start: block.number }, content: [item] });
    }
    previous = block;
  }
  return { type: "doc", content };
}

/** Teks polos menjadi baris; penanda format di dalamnya tetap teks. */
export const literalBlocks = (text: string): RichBlock[] =>
  splitLines(text).map(({ kind, text: line, number }) => ({ kind, spans: line ? [{ text: line, marks: "" }] : [], ...(number === undefined ? {} : { number }) }));

function spansOf(node: DocumentNode): RichSpan[] {
  const spans: RichSpan[] = [];
  node.descendants((child) => {
    if (!child.isText) return;
    const names = new Set(child.marks.map((mark) => mark.type.name));
    const marks = names.has("code") ? "c" : MARK_KEYS.filter(([, name]) => names.has(name)).map(([key]) => key).join("");
    spans.push({ text: (child.text ?? "").replace(/\n/g, " "), marks });
  });
  return spans;
}

const isBlank = (spans: readonly RichSpan[]) => !spans.some((span) => span.text.trim());

/** Baris-baris dari isi editor. Butir yang masih kosong tidak ikut disimpan. */
export function blocksOf(content: Fragment | DocumentNode): RichBlock[] {
  const blocks: RichBlock[] = [];
  content.forEach((node) => {
    const list = node.type.name === "bulletList" ? "bullet" : node.type.name === "orderedList" ? "number" : null;
    if (!list) {
      blocks.push({ kind: "line", spans: spansOf(node) });
      return;
    }
    let number = Number(node.attrs.start ?? 1);
    node.forEach((item) => {
      const spans = spansOf(item);
      if (isBlank(spans)) return;
      blocks.push(list === "bullet" ? { kind: list, spans } : { kind: list, spans, number: number++ });
    });
  });
  return blocks;
}

/** Salinan ke aplikasi lain: teks polos. Potongan satu baris disalin tanpa tanda daftarnya. */
export function copiedText(content: Fragment): string {
  const blocks = blocksOf(content);
  return plainText(formatRichText(blocks.length === 1 ? [{ kind: "line", spans: blocks[0]!.spans }] : blocks));
}
