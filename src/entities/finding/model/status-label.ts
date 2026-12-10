const LABEL: Record<string, string> = { open: "Open", closed: "Closed", closed_with_note: "Closed with note" };

/** Teks tampilan untuk status temuan yang tersimpan di BE. */
export function findingStatusLabel(status: string): string {
  return LABEL[status] ?? status;
}
