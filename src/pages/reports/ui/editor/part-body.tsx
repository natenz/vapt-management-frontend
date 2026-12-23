import type { ReactNode } from "react";
import { RichTextScope, RichTextToolbar } from "@/shared/ui/rich-text";

/**
 * Isi satu bagian, digulir di bawah judulnya. Bagian yang punya teks berformat mendapat toolbar di antara keduanya,
 * jadi toolbarnya tidak ikut tergulir. Di layar HP yang digulir halamannya; di sana toolbarnya menempel tepat di bawah
 * header (`-top-8` = padding atas `<main>` di `DashboardLayout`). `relative` supaya input foto yang disembunyikan ikut
 * tergulir di sini, bukan memanjangkan seluruh halaman.
 */
export function PartBody({ formatted = false, children }: { formatted?: boolean; children: ReactNode }) {
  const body = <div data-slot="part-body" className="@container relative min-h-0 flex-1 px-5 py-4 @min-[42rem]:overflow-y-auto">{children}</div>;
  if (!formatted) return body;
  return (
    <RichTextScope>
      <RichTextToolbar className="sticky -top-8 z-10 px-5" />
      {body}
    </RichTextScope>
  );
}
