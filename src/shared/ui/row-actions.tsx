/**
 * RowActions — aksi satu baris tabel/daftar di balik satu tombol "⋯".
 *
 * Aksi berbahaya (`danger`) dipisah garis di bawah. Klik tidak diteruskan ke
 * baris, jadi aman dipakai di baris yang bisa diklik.
 */
import { MoreHorizontal } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export interface RowAction {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Keterangan saat diarahkan, mis. alasan aksi dimatikan. */
  title?: string;
}

export function RowActions({ label, actions }: { label: string; actions: RowAction[] }) {
  // Aksi dijalankan setelah menu tertutup dan fokus kembali ke ⋯, supaya dialog yang dibukanya
  // mengembalikan fokus ke tombol ini saat ditutup.
  const pending = useRef<(() => void) | null>(null);
  if (actions.length === 0) return null;

  const item = (action: RowAction) => (
    <DropdownMenuItem
      key={action.label}
      disabled={action.disabled}
      title={action.title}
      onSelect={() => {
        pending.current = action.onSelect;
      }}
      className={cn(action.danger && "text-error data-[highlighted]:bg-error-hover")}
    >
      {action.icon}
      {action.label}
    </DropdownMenuItem>
  );
  const safe = actions.filter((a) => !a.danger);
  const danger = actions.filter((a) => a.danger);

  return (
    // Isi menu dirender lewat portal, tapi klik React tetap naik ke sini; hentikan sebelum sampai ke baris.
    <span className="inline-flex" onClick={(event) => event.stopPropagation()}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="quiet" size="icon-sm" aria-label={label}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={4}
          className="w-44"
          // Dipanggil sebelum Radix memfokuskan ⋯; aksinya ditunda satu microtask supaya jalan sesudahnya.
          onCloseAutoFocus={() => {
            const run = pending.current;
            if (!run) return;
            pending.current = null;
            queueMicrotask(run);
          }}
        >
          {safe.map(item)}
          {danger.length > 0 && safe.length > 0 ? <DropdownMenuSeparator /> : null}
          {danger.map(item)}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
