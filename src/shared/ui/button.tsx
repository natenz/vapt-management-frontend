/**
 * Button — Design.md § Component Guidelines > Button
 *
 * "An outline-first action button in a 40px rounded rectangle, with solid,
 *  quiet and text-link variants."
 *
 * Aturan yang dikodekan di sini:
 *  - Ringkas (permintaan PM, 14 Des; acuan template Ticketly): 32px, padding
 *    space-3, radius-sm, label 13px medium. Baris tabel memakai `size="sm"`
 *    (28px), tombol ikon `size="icon"` / `"icon-sm"`. Jangan menimpa tinggi
 *    lewat className; pilih ukurannya.
 *  - Hover outline: isi brand-tint dan label berubah ke brand-hover.
 *  - Pressed: brand-pressed. Disabled: border-strong + ink-disabled.
 *  - Loading menjaga lebar dan menukar ikon belakang dengan spinner 16px.
 *  - Focus memakai shadow-focus (utility focus-ring).
 *  - "Never make a button a pill" -> tidak ada varian radius-full.
 */
import * as React from "react";
import { Slot, Slottable } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/cn";
import { Spinner } from "@/shared/ui/spinner";

const buttonVariants = cva(
  [
    "group inline-flex shrink-0 items-center justify-center gap-1.5",
    "rounded-sm font-medium whitespace-nowrap",
    "transition-[color,background-color,border-color,box-shadow] duration-150 ease-out",
    "focus-ring",
    "disabled:cursor-not-allowed",
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        /** Default dan call to action utama. */
        outline: [
          "border border-brand bg-bg text-brand",
          "hover:bg-brand-tint hover:text-brand-hover",
          "active:bg-brand-soft active:text-brand-pressed",
          "disabled:border-border-strong disabled:bg-bg disabled:text-ink-disabled",
        ],
        /**
         * Satu-satunya konversi yang harus mengungguli semuanya. Satu per view.
         *
         * Memakai `surface-brand`, bukan `brand`. Spec Button menulis
         * "Solid (brand fill, on-brand label)" dan di tema terang keduanya
         * identik (red-600). Tapi `brand` adalah warna TINTA: di tema gelap ia
         * naik ke red-400 supaya link tetap terbaca, dan teks putih di atas
         * red-400 hanya mencapai 3.39:1. `surface-brand` adalah token ISIAN
         * milik spec dan tetap red-600 di kedua tema, jadi pasangannya dengan
         * `on-brand` lolos 5.01:1 di mana pun.
         */
        solid: [
          "bg-surface-brand text-on-brand",
          "hover:bg-surface-brand-hover",
          "active:bg-surface-brand-pressed",
          "disabled:bg-surface-subtle disabled:text-ink-disabled",
        ],
        /** Cancel dan aksi tersier. */
        quiet: [
          "text-ink-secondary",
          "hover:bg-surface-hover hover:text-ink",
          "active:bg-surface-hover active:text-ink",
          // Tombol yang membuka menu tetap menyala selama menunya terbuka.
          "data-[state=open]:bg-surface-hover data-[state=open]:text-ink",
          "disabled:bg-transparent disabled:text-ink-disabled",
        ],
        /** Aksi per-card dengan penekanan visual minimal. */
        link: [
          "text-brand",
          "hover:text-brand-hover",
          "active:text-brand-pressed",
          "disabled:text-ink-disabled",
        ],
      },
      size: {
        md: "h-8 px-3 text-[13px]",
        sm: "h-7 px-2.5 text-xs [&_svg]:size-3.5",
        icon: "size-8 px-0 text-[13px]",
        "icon-sm": "size-7 px-0 text-xs [&_svg]:size-3.5",
      },
    },
    // Tombol bergaya tautan tidak punya kotak, apa pun ukurannya.
    compoundVariants: [{ variant: "link", className: "size-auto h-auto gap-1 px-0" }],
    defaultVariants: { variant: "outline", size: "md" },
  },
);

type ButtonProps = React.ComponentPropsWithoutRef<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Ikon setelah label untuk status atau affordance fungsional. */
    trailingIcon?: React.ReactNode;
    /** Ikon sebelum label. */
    leadingIcon?: React.ReactNode;
    /** Menjaga lebar tombol dan menukar trailing icon dengan spinner 16px. */
    loading?: boolean;
  };

function Button({
  className,
  variant,
  size,
  asChild = false,
  trailingIcon,
  leadingIcon,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";

  // Loading menukar ikon belakang dengan spinner, bukan menambah elemen baru,
  // supaya lebar tombol tidak berubah.
  const trailing = loading ? <Spinner /> : trailingIcon;

  return (
    <Comp
      data-slot="button"
      data-loading={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {leadingIcon}
      {/*
       * Slottable menandai MANA anak yang menjadi target slot saat asChild
       * dipakai. Tanpa ini, Slot menerima tiga anak (ikon depan, label, ikon
       * belakang) dan melempar "Expected a single React element child".
       * Di luar Slot, Slottable hanya meneruskan anaknya apa adanya.
       */}
      <Slottable>{children}</Slottable>
      {trailing ? <span className="inline-flex shrink-0">{trailing}</span> : null}
    </Comp>
  );
}

export { Button, buttonVariants };
export type { ButtonProps };
