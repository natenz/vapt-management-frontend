import { describe, expect, it } from "vitest";
import cases from "./cases.json";
import { formatRichText, parseRichText, plainText, type RichBlock } from "./rich-text";

type Case = { name: string; text: string; blocks: [RichBlock["kind"], [string, string][], number?][]; plain?: string; saved?: string };

// File yang sama dipakai tes server (internal/richtext/testdata), supaya layar dan Word membaca hal yang sama.
describe.each(cases as Case[])("$name", ({ text, blocks, plain, saved }) => {
  const lines = text.replace(/\r\n|\v|\f/g, "\n");

  it("dibaca jadi baris dan format", () => {
    const shape = parseRichText(text).map((b) => [b.kind, b.spans.map((s) => [s.text, s.marks]), ...(b.number === undefined ? [] : [b.number])]);
    expect(shape).toEqual(blocks);
  });
  it("teks polosnya", () => expect(plainText(text)).toBe(plain ?? lines));
  it("disimpan dalam bentuk baku", () => {
    expect(formatRichText(parseRichText(text))).toBe(saved ?? lines);
    expect(parseRichText(formatRichText(parseRichText(text)))).toEqual(parseRichText(text));
  });
});

it("bolak-balik tidak mengubah teks acak yang penuh penanda", () => {
  let seed = 7;
  const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const pieces = ["[b]", "[/b]", "[i]", "[/i]", "[u]", "[/u]", "[code]", "[/code]", "\\", "\\\\", "a", " ", "- ", "1. ", "\n", "x["];
  for (let i = 0; i < 4000; i++) {
    const text = Array.from({ length: 1 + next(14) }, () => pieces[next(pieces.length)]).join("");
    const blocks = parseRichText(text);
    const saved = formatRichText(blocks);
    expect(parseRichText(saved), JSON.stringify(text)).toEqual(blocks);
    expect(formatRichText(parseRichText(saved))).toBe(saved);
  }
});

it("teks tanpa penanda selalu disimpan persis seperti diketik", () => {
  for (const line of ["C:\\temp\\[x]", "a [i] b", "\\[u]", "{{7*7}}", "-", "  spasi  "]) expect(formatRichText([{ kind: "line", spans: [{ text: line, marks: "" }] }])).toBe(line);
});
