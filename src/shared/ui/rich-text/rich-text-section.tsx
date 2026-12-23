import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { FieldGroup } from "@/shared/ui/input";
import { RichTextToolbar } from "./rich-text-toolbar";
import { RichTextScope } from "./scope";

type Props = {
  children: ReactNode;
  className?: string;
  /** Kalau yang menggulung punya padding atas, isi `-top-*` sebesar padding itu supaya toolbar menempel di tepinya. */
  toolbarClassName?: string;
};

/** Kelompok isian dengan satu toolbar yang tetap terlihat selama kelompoknya digulir. */
export function RichTextSection({ children, className, toolbarClassName }: Props) {
  return (
    <RichTextScope>
      <FieldGroup className={className}>
        {/* Lebih lebar 4px di kiri dan kanan supaya garis fokus kotak di bawahnya ikut tertutup. */}
        <RichTextToolbar className={cn("sticky top-0 z-10 -mx-1 border-t px-1", toolbarClassName)} />
        {children}
      </FieldGroup>
    </RichTextScope>
  );
}
