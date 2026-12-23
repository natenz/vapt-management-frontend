/**
 * Teks berformat yang disimpan di kolom teks biasa (temuan, katalog, teks report):
 *
 *   [b]tebal[/b] [i]miring[/i] [u]garis bawah[/u] [code]kode[/code]
 *   - butir daftar
 *   1. butir bernomor
 *
 * Bukan Markdown: teks pentest penuh `*`, `_`, backtick, dan `<b>` di payload, yang akan terbaca sebagai format.
 * Penanda tanpa pasangan di baris yang sama adalah teks, jadi teks lama tampil persis seperti dulu.
 * Server membacanya dengan aturan yang sama (`internal/richtext`); contohnya di `cases.json`.
 */
export type MarkKey = "b" | "i" | "u" | "c";

/** `marks` berurutan "biu", atau "c" (kode tidak membawa format lain). */
export type RichSpan = { text: string; marks: string };
export type RichBlock = { kind: "line" | "bullet" | "number"; spans: RichSpan[]; number?: number };

const MARKS = [["b", "b"], ["i", "i"], ["u", "u"]] as const;
const TYPES = ["b", "i", "u", "code"] as const;
type TagType = (typeof TYPES)[number];

const TAG = /(\\*)\[(\/?)(b|i|u|code)\]/g;
const BULLET = /^- (.*\S.*)$/;
const NUMBER = /^(0|[1-9]\d{0,2})\. (.*\S.*)$/;

/** Penanda hanya berarti kalau di baris itu ada pembuka yang diikuti penutupnya. */
const isLive = (line: string, type: TagType) => {
  const open = line.indexOf(`[${type}]`);
  return open >= 0 && line.lastIndexOf(`[/${type}]`) > open;
};

type Token = { text: string } | { type: TagType; close: boolean; raw: string; active?: boolean };

function addSpan(spans: RichSpan[], text: string, marks: string) {
  if (!text) return;
  const last = spans.at(-1);
  if (last?.marks === marks) last.text += text; else spans.push({ text, marks });
}

function parseLine(line: string): RichSpan[] {
  const live = new Set(TYPES.filter((type) => isLive(line, type)));
  if (live.size === 0) return line ? [{ text: line, marks: "" }] : [];

  const tokens: (Token | { code: string })[] = [];
  const text = (value: string) => { if (value) tokens.push({ text: value }); };
  let at = 0;
  TAG.lastIndex = 0;
  for (let m = TAG.exec(line); m; m = TAG.exec(line)) {
    const [whole, slashes = "", slash, name] = m;
    const type = name as TagType;
    if (!live.has(type)) continue;
    text(line.slice(at, m.index) + "\\".repeat(slashes.length >> 1));
    at = m.index + whole.length;
    const raw = whole.slice(slashes.length);
    if (slashes.length % 2 === 1) { text(raw); continue; }
    const code = type === "code" && !slash ? readCode(line, at) : null;
    if (code) {
      tokens.push({ code: code.text });
      at = TAG.lastIndex = code.end;
    } else if (type === "code") {
      text(raw);
    } else {
      tokens.push({ type, close: Boolean(slash), raw });
    }
  }
  text(line.slice(at));

  // Tiap jenis dipasangkan sendiri-sendiri, jadi format boleh saling menyilang.
  for (const [, type] of MARKS) {
    const own = tokens.filter((t): t is Extract<Token, { type: TagType }> => "type" in t && t.type === type);
    for (let i = 0; i < own.length; i++) {
      if (own[i]!.close) continue;
      const end = own.findIndex((t, j) => j > i && t.close);
      if (end < 0) break;
      own[i]!.active = own[end]!.active = true;
      i = end;
    }
  }

  const spans: RichSpan[] = [];
  const on = new Set<string>();
  const marks = () => MARKS.filter(([key]) => on.has(key)).map(([key]) => key).join("");
  for (const token of tokens) {
    if ("code" in token) addSpan(spans, token.code, "c");
    else if ("text" in token) addSpan(spans, token.text, marks());
    else if (!token.active) addSpan(spans, token.raw, marks());
    else if (token.close) on.delete(token.type);
    else on.add(token.type);
  }
  return spans;
}

/** Isi kode sampai penutupnya; di dalamnya hanya `[/code]` yang punya arti. */
function readCode(line: string, from: number): { text: string; end: number } | null {
  let text = "";
  let at = from;
  for (const m of line.slice(from).matchAll(/(\\*)\[\/code\]/g)) {
    const start = from + m.index;
    const slashes = m[1]!.length;
    text += line.slice(at, start) + "\\".repeat(slashes >> 1);
    at = start + m[0].length;
    if (slashes % 2 === 0) return { text, end: at };
    text += "[/code]";
  }
  return null;
}

/** Baris-baris teks dan jenisnya, sebelum formatnya dibaca. */
export function splitLines(text: string): { kind: RichBlock["kind"]; text: string; number?: number }[] {
  return text.replace(/\r\n|\v|\f/g, "\n").split("\n").map((line) => {
    const bullet = BULLET.exec(line);
    if (bullet) return { kind: "bullet", text: bullet[1]! };
    const number = NUMBER.exec(line);
    if (number) return { kind: "number", text: number[2]!, number: Number(number[1]) };
    return { kind: "line", text: line };
  });
}

export const parseRichText = (text: string): RichBlock[] =>
  splitLines(text).map(({ kind, text: line, number }) => ({ kind, spans: parseLine(line), ...(number === undefined ? {} : { number }) }));

const prefixOf = (block: RichBlock) => (block.kind === "bullet" ? "- " : block.kind === "number" ? `${block.number ?? 1}. ` : "");

function formatLine(spans: readonly RichSpan[]): string {
  const merged: RichSpan[] = [];
  for (const span of spans) addSpan(merged, span.text, span.marks);

  const pieces: { text: string; code: boolean; tag: boolean }[] = [];
  const tag = (text: string) => pieces.push({ text, code: false, tag: true });
  let marks = "";
  for (const span of [...merged, { text: "", marks: "" }]) {
    const code = span.marks === "c";
    const next = code ? "" : span.marks;
    for (const [key, type] of [...MARKS].reverse()) if (marks.includes(key) && !next.includes(key)) tag(`[/${type}]`);
    for (const [key, type] of MARKS) if (next.includes(key) && !marks.includes(key)) tag(`[${type}]`);
    marks = next;
    if (code) tag("[code]");
    if (span.text) pieces.push({ text: span.text, code, tag: false });
    if (code) tag("[/code]");
  }

  const line = pieces.map((p) => p.text).join("");
  const live = new Set<string>(TYPES.filter((type) => isLive(line, type)));
  if (live.size === 0) return line;
  return pieces.map((piece, i) => {
    if (piece.tag) return piece.text;
    // Penanda yang harus tetap jadi teks diberi garis miring; garis miring yang menempel di depannya digandakan.
    const escaped = piece.text.replace(piece.code ? /(\\*)(\[\/(code)\])/g : TAG, (whole, slashes: string, ...rest) => {
      const type = piece.code ? "code" : (rest[1] as string);
      return live.has(type) ? `${slashes}${slashes}\\${whole.slice(slashes.length)}` : whole;
    });
    return pieces[i + 1]?.tag ? escaped.replace(/\\+$/, (slashes) => slashes + slashes) : escaped;
  }).join("");
}

/** Kebalikan `parseRichText`, selalu dalam bentuk baku yang sama. */
export const formatRichText = (blocks: readonly RichBlock[]): string => blocks.map((b) => prefixOf(b) + formatLine(b.spans)).join("\n");

/** Tanpa penanda format, untuk ringkasan dan pencarian. */
export const plainText = (text: string): string =>
  parseRichText(text).map((b) => prefixOf(b) + b.spans.map((s) => s.text).join("")).join("\n");
