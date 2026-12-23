import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { parseRichText, type RichBlock, type RichSpan } from "@/shared/lib/rich-text";

/** Daftar dan kode, sama di kotak teks dan di tampilannya. */
export const RICH_TEXT_STYLE = [
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_strong]:font-semibold",
  "[&_code]:rounded-xs [&_code]:bg-surface-hover [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.92em]",
].join(" ");

function Span({ span: { text, marks } }: { span: RichSpan }) {
  if (marks === "c") return <code>{text}</code>;
  let node: ReactNode = text;
  if (marks.includes("u")) node = <u>{node}</u>;
  if (marks.includes("i")) node = <em>{node}</em>;
  if (marks.includes("b")) node = <strong>{node}</strong>;
  return node;
}

const Spans = ({ of }: { of: readonly RichSpan[] }) => of.map((span, i) => <Span key={i} span={span} />);

/** Baris sejenis yang berurutan jadi satu kelompok; nomor yang meloncat memulai daftar baru. */
function groupBlocks(blocks: readonly RichBlock[]): RichBlock[][] {
  const groups: RichBlock[][] = [];
  for (const block of blocks) {
    const last = groups.at(-1)?.at(-1);
    const continues = last?.kind === block.kind && (block.kind !== "number" || block.number === (last.number ?? 0) + 1);
    if (continues) groups.at(-1)!.push(block); else groups.push([block]);
  }
  return groups;
}

/** Teks tersimpan dengan formatnya. Isinya selalu ditulis sebagai teks, tidak pernah sebagai HTML. */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("wrap-break-word", RICH_TEXT_STYLE, className)}>
      {groupBlocks(parseRichText(text)).map((group, i) => {
        const [first] = group;
        if (first!.kind === "line") {
          return group.map((block, j) => <p key={`${i}-${j}`} className="whitespace-pre-wrap">{block.spans.length ? <Spans of={block.spans} /> : <br />}</p>);
        }
        const items = group.map((block, j) => <li key={j} className="whitespace-pre-wrap"><Spans of={block.spans} /></li>);
        return first!.kind === "bullet" ? <ul key={i}>{items}</ul> : <ol key={i} start={first!.number}>{items}</ol>;
      })}
    </div>
  );
}
