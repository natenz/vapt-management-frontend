import { fireEvent } from "@testing-library/react";

const clipboard = (data: Record<string, string>) => ({ clipboardData: { getData: (type: string) => data[type] ?? "", types: Object.keys(data), files: [] } });

/** Tempel ke kotak teks berformat; ditangani editornya sendiri, seperti tempelan sungguhan. */
export function pasteRichText(box: HTMLElement, text: string, html?: string) {
  fireEvent.focus(box);
  fireEvent.paste(box, clipboard({ "text/plain": text, ...(html ? { "text/html": html } : {}) }));
}

/** Ganti seluruh isi kotak: pilih semua, lalu tempel (atau hapus kalau kosong). */
export function fillRichText(box: HTMLElement, text: string) {
  fireEvent.focus(box);
  fireEvent.keyDown(box, { key: "a", code: "KeyA", ctrlKey: true });
  if (text) pasteRichText(box, text); else fireEvent.keyDown(box, { key: "Backspace", code: "Backspace" });
}

/** Isi kotak sebagai baris teks, tanpa format. */
export const richTextOf = (box: HTMLElement) =>
  [...box.children].flatMap((el) =>
    el instanceof HTMLOListElement ? [...el.children].map((li, i) => `${el.start + i}. ${li.textContent}`)
      : el instanceof HTMLUListElement ? [...el.children].map((li) => `- ${li.textContent}`)
        : [el.textContent ?? ""]).join("\n");
