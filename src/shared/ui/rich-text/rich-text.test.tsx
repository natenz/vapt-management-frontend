import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { fillRichText, pasteRichText, richTextOf } from "@/shared/testing/rich-text";
import { Field, Input } from "@/shared/ui/input";
import { RichText, RichTextEditor, RichTextScope, RichTextToolbar } from ".";

let saved = "";
function Form({ initial = "", disabled = false, error }: { initial?: string; disabled?: boolean; error?: string }) {
  const [value, setValue] = useState(initial);
  const [other, setOther] = useState("lain");
  saved = value;
  return (
    <RichTextScope>
      <RichTextToolbar />
      <Field label="Impact" error={error}>{(f) => <RichTextEditor {...f} value={value} onChange={setValue} disabled={disabled} />}</Field>
      <Field label="References">{(f) => <RichTextEditor {...f} value={other} onChange={setOther} />}</Field>
      <Field label="Title">{(f) => <Input {...f} />}</Field>
      <button type="button" onClick={() => setValue("[b]Dari CVE[/b]\n- satu")}>Fill</button>
    </RichTextScope>
  );
}
const box = (name = "Impact") => screen.getByRole("textbox", { name });
const tool = (name: string) => within(screen.getByRole("toolbar", { name: "Text formatting" })).getByRole("button", { name });
const start = (initial = "", props = {}) => {
  render(<Form initial={initial} {...props} />);
  return userEvent.setup();
};

describe("kotak teks berformat", () => {
  it("menampilkan teks tersimpan dengan formatnya", () => {
    start("Isi [b]tebal[/b] [i]miring[/i] [u]garis[/u] [code]<b>[/code]\n\n- a\n- b\n3. c");
    const area = box();
    expect(area.querySelector("strong")).toHaveTextContent("tebal");
    expect(area.querySelector("em")).toHaveTextContent("miring");
    expect(area.querySelector("u")).toHaveTextContent("garis");
    expect(area.querySelector("code")).toHaveTextContent("<b>");
    expect(area.querySelectorAll("ul li")).toHaveLength(2);
    expect(area.querySelector("ol")).toHaveAttribute("start", "3");
    expect(richTextOf(area)).toBe("Isi tebal miring garis <b>\n\n- a\n- b\n3. c");
  });

  it("tidak mengubah teks yang hanya dibuka", async () => {
    const user = start("x = arr[i]\n  **a**\n\n");
    await user.click(box());
    await user.click(box("Title"));
    expect(saved).toBe("x = arr[i]\n  **a**\n\n");
  });

  it("toolbar memformat ketikan di kotak yang sedang dipakai", async () => {
    const user = start();
    await user.click(box());
    await user.click(tool("Bold"));
    expect(tool("Bold")).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("tebal");
    await user.click(tool("Bold"));
    await user.keyboard(" biasa");
    expect(saved).toBe("[b]tebal[/b] biasa");
  });

  it.each([["Italic", "i"], ["Underline", "u"], ["Code", "code"]])("%s disimpan sebagai [%s]", async (name, tag) => {
    const user = start();
    await user.click(box());
    await user.click(tool(name));
    await user.keyboard("isi");
    expect(saved).toBe(`[${tag}]isi[/${tag}]`);
  });

  it("daftar: butir baru dengan Enter, keluar dengan Enter di butir kosong", async () => {
    const user = start();
    await user.click(box());
    await user.click(tool("Bulleted list"));
    await user.keyboard("satu{Enter}dua{Enter}");
    expect(saved).toBe("- satu\n- dua");
    await user.keyboard("{Enter}selesai");
    expect(saved).toBe("- satu\n- dua\nselesai");
    await user.click(tool("Numbered list"));
    expect(saved).toBe("- satu\n- dua\n1. selesai");
  });

  it("mengetik '- ' atau '3. ' memulai daftar, tapi tanda bintang dan garis bawah tetap teks", async () => {
    const user = start();
    await user.click(box());
    await user.keyboard("- a{Enter}{Enter}3. b{Enter}{Enter}*c* _d_ `e` **f**{Enter}* g");
    expect(saved).toBe("- a\n3. b\n*c* _d_ `e` **f**\n* g");
  });

  it("undo dan redo", async () => {
    const user = start("awal");
    expect(tool("Undo")).toBeDisabled();
    pasteRichText(box(), "baru ");
    await user.click(tool("Undo"));
    expect(saved).toBe("awal");
    await user.click(tool("Redo"));
    expect(richTextOf(box())).toContain("baru");
  });

  it("toolbar mati selama tidak ada kotak teks yang dipakai", async () => {
    const user = start();
    expect(tool("Bold")).toBeDisabled();
    await user.click(box());
    expect(tool("Bold")).toBeEnabled();
    await user.click(box("Title"));
    expect(tool("Bold")).toBeDisabled();
  });

  it("toolbar bisa dipakai lewat keyboard", async () => {
    const user = start();
    await user.click(box());
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(tool("Code")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(box()).toHaveFocus();
    await user.keyboard("id");
    expect(saved).toBe("[code]id[/code]");
  });

  it("tempelan teks polos utuh: baris kosong, spasi, dan penandanya tetap teks", () => {
    start();
    pasteRichText(box(), "POST /login HTTP/1.1\r\nHost: a\r\n\r\n  {\"q\": \"[b]x[/b]\"}");
    expect(richTextOf(box())).toBe("POST /login HTTP/1.1\nHost: a\n\n  {\"q\": \"[b]x[/b]\"}");
    expect(box().querySelector("strong")).toBeNull();
    expect(saved).toBe("POST /login HTTP/1.1\nHost: a\n\n  {\"q\": \"\\[b]x\\[/b]\"}");
  });

  it("tempelan dari halaman web atau Word membawa format yang dikenal saja", () => {
    start();
    pasteRichText(box(), "apa saja", '<h2>Judul</h2><p style="color:red">Isi <b>tebal</b><br>baris <a href="https://a.id">tautan</a></p><ul><li>satu</li><li>dua<ul><li>tiga</li></ul></li></ul>');
    expect(saved).toBe("Judul\nIsi [b]tebal[/b]\nbaris tautan\n- satu\n- dua\n- tiga");
  });

  it("daftar yang ditempel dari Word tetap daftar", () => {
    start();
    const item = (marker: string, text: string) => `<p class=MsoListParagraph style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${marker}<span>&nbsp;&nbsp; </span></span><![endif]>${text}</p>`;
    pasteRichText(box(), "apa saja", `<p class=MsoNormal>Langkah:</p>${item("1.", "<b>Buka</b> login")}${item("2.", "Kirim")}${item("·", "Catatan")}<p class=MsoNormal>Selesai</p>`);
    expect(saved).toBe("Langkah:\n1. [b]Buka[/b] login\n2. Kirim\n- Catatan\nSelesai");
  });

  it("tempelan dari Google Docs tidak menjadi tebal semua", () => {
    start();
    pasteRichText(box(), "apa saja", '<b style="font-weight:normal;"><p><span style="font-weight:400">Isi </span><span style="font-weight:700">tebal</span></p></b>');
    expect(saved).toBe("Isi [b]tebal[/b]");
  });

  it("baris baru di dalam butir daftar yang ditempel menjadi spasi", () => {
    start();
    pasteRichText(box(), "apa saja", "<ul><li>satu<br>lagi</li></ul>");
    expect(saved).toBe("- satu lagi");
  });

  it("tempelan kode dari web atau editor kode memakai teks polosnya", () => {
    start();
    pasteRichText(box(), "GET / HTTP/1.1\n  Host: a", '<pre><b>GET</b> / HTTP/1.1\n  Host: a</pre>');
    expect(saved).toBe("GET / HTTP/1.1\n  Host: a");
  });

  it("isi yang diganti dari luar langsung tampil, dan bisa di-undo", async () => {
    const user = start("lama");
    await user.click(screen.getByRole("button", { name: "Fill" }));
    expect(richTextOf(box())).toBe("Dari CVE\n- satu");
    await user.click(box());
    expect(tool("Undo")).toBeEnabled();
    await user.click(tool("Undo"));
    expect(saved).toBe("lama");
  });

  it("tombol di kotak yang satu tidak menyentuh kotak lain", async () => {
    const user = start("satu");
    await user.click(box("References"));
    await user.click(tool("Bulleted list"));
    expect(richTextOf(box("References"))).toBe("- lain");
    expect(saved).toBe("satu");
  });

  it("terhubung ke label dan pesan galatnya", async () => {
    const user = start("", { error: "Too long" });
    expect(box()).toHaveAccessibleDescription("Too long");
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(box()).toHaveAttribute("aria-multiline", "true");
    expect(screen.getByLabelText("Impact")).toBe(box());
    await user.click(screen.getByText("Impact"));
    expect(box()).toHaveFocus();
  });

  it("terkunci saat dinonaktifkan", () => {
    start("tetap", { disabled: true });
    expect(box()).toHaveAttribute("contenteditable", "false");
    expect(box()).toHaveAttribute("aria-disabled", "true");
    pasteRichText(box(), "x");
    expect(saved).toBe("tetap");
  });

  it("isi bisa dikosongkan", () => {
    start("[b]a[/b]\n- b");
    fillRichText(box(), "");
    expect(saved).toBe("");
  });

  it("salinan ke aplikasi lain berupa teks polos", () => {
    start("Isi [b]tebal[/b]\n\n- a\n- b");
    fireEvent.keyDown(box(), { key: "a", code: "KeyA", ctrlKey: true });
    const data = new Map<string, string>();
    fireEvent.copy(box(), { clipboardData: { clearData: () => data.clear(), setData: (type: string, value: string) => data.set(type, value) } });
    expect(data.get("text/plain")).toBe("Isi tebal\n\n- a\n- b");
  });
});

describe("RichText", () => {
  it("menampilkan format, daftar, dan baris tanpa HTML dari isinya", () => {
    const { container } = render(<RichText text={"Isi [b]te[i]bal[/i][/b] [code]<img src=x onerror=alert(1)>[/code]\n\n- a\n- b\n2. c"} />);
    expect([...container.querySelectorAll("strong")].map((el) => el.textContent).join("")).toBe("tebal");
    expect(container.querySelector("em")).toHaveTextContent("bal");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("code")).toHaveTextContent("<img src=x onerror=alert(1)>");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(container.querySelector("ol")).toHaveAttribute("start", "2");
  });
});
