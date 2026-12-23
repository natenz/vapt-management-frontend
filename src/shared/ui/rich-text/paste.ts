/** Format yang bisa disimpan editor. Tempelan tanpa salah satunya lebih utuh sebagai teks polos (baris kosong, spasi). */
const KNOWN_FORMAT = /<(?:b|strong|i|em|u|code|ul|ol)\b|font-weight:\s*(?:bold|[5-9]00)|font-style:\s*italic|text-decoration[^;"']*underline|mso-list/i;
/** Kode dari halaman web dan editor kode: hanya teks polosnya yang menjaga baris dan spasi. */
const PREFORMATTED = /<pre\b|white-space:\s*pre/i;

export const prefersPlainText = (html: string) => PREFORMATTED.test(html) || !KNOWN_FORMAT.test(html);

const BLOCK = "p,div,h1,h2,h3,h4,h5,h6,blockquote,section,article,body";

/** `<br>` menjadi baris sendiri; di dalam butir daftar dan sel tabel cukup spasi. */
function splitBreaks(body: HTMLElement) {
  for (const br of body.querySelectorAll("br")) {
    const holder = br.closest(`li,td,th,${BLOCK}`);
    if (!holder) continue;
    if (holder.matches("li,td,th")) {
      br.replaceWith(" ");
      continue;
    }
    const range = body.ownerDocument.createRange();
    range.setStartAfter(br);
    range.setEnd(holder, holder.childNodes.length);
    const rest = holder === body ? body.ownerDocument.createElement("div") : (holder.cloneNode(false) as HTMLElement);
    rest.append(range.extractContents());
    br.remove();
    if (!rest.textContent?.trim() && !rest.querySelector("br")) continue;
    if (holder === body) body.append(rest); else holder.after(rest);
  }
}

/** Word menempel daftar sebagai paragraf biasa yang tandanya ("·", "1.") ikut jadi teks. */
function wordLists(body: HTMLElement) {
  let list: HTMLElement | null = null;
  for (const p of body.querySelectorAll<HTMLElement>('p[style*="mso-list"]')) {
    const marker = p.querySelector<HTMLElement>('[style*="mso-list:"][style*="gnore"]');
    if (!marker) continue;
    const tag = /^\w+[.)]/.test(marker.textContent?.trim() ?? "") ? "ol" : "ul";
    marker.remove();
    if (!list || list.localName !== tag || p.previousElementSibling !== list) {
      list = body.ownerDocument.createElement(tag);
      p.before(list);
    }
    const item = body.ownerDocument.createElement("li");
    item.append(...p.childNodes);
    list.append(item);
    p.remove();
  }
}

export function cleanPastedHtml(html: string): string {
  if (!/<br|mso-list/i.test(html)) return html;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  wordLists(body);
  splitBreaks(body);
  return body.innerHTML;
}
